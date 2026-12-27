import "server-only";
import { randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { accountLinks, accounts } from "@/lib/supabase/admin";
import { Problem } from "@/lib/utils/errors";
import { accountRow } from "@/lib/validations/accounts";
import type { AccountResult, AccountRow, ParticipantAccount } from "@/types/portal";
import { call, readAll } from "./database";

/**
 * Accounts for people who are already registered. scripts/participant-accounts.mjs does the same for a whole
 * event from the command line, by the same rules. The database has the last word on every link.
 */
type Person = { id: string; full_name: string; email: string | null; user_id: string | null; from_account: boolean };
type Registration = { participant_id: string; registration_number: string; event_id: string; events: { name: string } };
type Invited = { participant_id: string; status: "PENDING" | "SENDING" | "SENT" | "FAILED"; error_message: string | null; attempted_at: string | null; sent_at: string | null };
type Account = { id: string; email: string; role: string; must_change_password: boolean };

const same = (value: string | null | undefined) => (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");

/** Twelve characters that can't be mistaken for each other, such as "kfm4-xw7q-t2hd". Always has a letter and a number. */
function temporaryPassword(): string {
  const letters = "abcdefghjkmnpqrstuvwxyz";
  const digits = "23456789";
  for (;;) {
    const text = Array.from({ length: 12 }, () => (letters + digits)[randomInt(letters.length + digits.length)]).join("");
    if (/[a-z]/.test(text) && /\d/.test(text)) return text.replace(/(.{4})(?=.)/g, "$1-");
  }
}

/** Read as the admin, so the database checks their role again. */
async function records(db: SupabaseClient) {
  const [people, registrations, profiles, invitations] = await Promise.all([
    readAll<Person>((from, to) => db.from("participants").select("id, full_name, email, user_id, from_account", { count: "exact" }).order("id").range(from, to)),
    readAll<Registration>((from, to) => db.from("event_registrations").select("participant_id, registration_number, event_id, events(name)", { count: "exact" }).neq("registration_status", "CANCELLED").order("id").range(from, to)),
    readAll<Account>((from, to) => db.from("profiles").select("id, email, role, must_change_password", { count: "exact" }).order("id").range(from, to)),
    readAll<Invited>((from, to) => db.from("account_invitations").select("participant_id, status, error_message, attempted_at, sent_at", { count: "exact" }).order("participant_id").range(from, to)),
  ]);
  return { people, registrations, profiles, invitations };
}

/** Accepted is certain: they chose a password. Sent only means that Supabase's mail server took the email. */
function invitationOf(row: Invited | undefined, accepted: boolean): ParticipantAccount["invitation"] {
  if (!row) return null;
  const at = { sentAt: row.sent_at };
  if (accepted) return row.sent_at ? { status: "ACCEPTED", message: null, ...at } : null;
  if (row.status !== "SENDING") return { status: row.status, message: row.error_message, ...at };
  // A server that stopped in the middle never said how it went.
  const stuck = Date.now() - Date.parse(row.attempted_at ?? "") > 5 * 60_000;
  return stuck ? { status: "FAILED", message: "Sending was interrupted, so it may have arrived.", ...at } : { status: "PENDING", message: null, ...at };
}

export async function listAccounts(db: SupabaseClient): Promise<ParticipantAccount[]> {
  const { people, registrations, profiles, invitations } = await records(db);
  const invited = new Map(invitations.map((i) => [i.participant_id, i]));
  const byPerson = Map.groupBy(registrations, (r) => r.participant_id);
  const temporary = new Set(profiles.filter((p) => p.must_change_password).map((p) => p.id));
  return people
    .filter((p) => byPerson.has(p.id))
    .map((p) => ({
      participantId: p.id, name: p.full_name, email: p.email ?? "", status: !p.user_id ? ("NONE" as const) : temporary.has(p.user_id) ? ("TEMPORARY" as const) : ("ACTIVE" as const),
      registrations: (byPerson.get(p.id) ?? []).map((r) => ({ eventId: r.event_id, eventName: r.events.name, registrationNumber: r.registration_number })),
      invitation: invitationOf(invited.get(p.id), Boolean(p.user_id && !temporary.has(p.user_id))),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

type Plan = { action: "CREATE" | "REPLACE" | "LINK" | "RENEW"; person: Person; userId?: string };
type Refusal = { outcome: "DUPLICATE" | "FAILED"; message: string };

/** Finds whose row each one is, and what has to be done for them. Changes nothing. */
function planner({ people, registrations, profiles }: Awaited<ReturnType<typeof records>>, renew: boolean) {
  const personById = new Map(people.map((p) => [p.id, p]));
  const byNumber = Map.groupBy(registrations, (r) => same(r.registration_number));
  const byEmail = Map.groupBy(people.filter((p) => p.email && !p.from_account), (p) => same(p.email));
  const accountByEmail = new Map(profiles.map((p) => [same(p.email), p]));
  const accountById = new Map(profiles.map((p) => [p.id, p]));
  const owned = new Set(people.map((p) => p.user_id));
  const taken = new Set<string>();
  const failed = (message: string): Refusal => ({ outcome: "FAILED", message });
  const duplicate = (message: string): Refusal => ({ outcome: "DUPLICATE", message });

  return (row: AccountRow): Plan | Refusal => {
    const holders = [...new Set(byNumber.get(same(row.registrationNumber))?.map((r) => r.participant_id))].flatMap((id) => personById.get(id) ?? []);
    if (!holders.length) return failed("No registration has this ID. Import the person under Participants first.");
    const withEmail = holders.filter((p) => same(p.email) === same(row.email));
    if (!withEmail.length) return failed(holders.every((p) => !p.email) ? "The registration has no email address. Add it under Participants first." : "The registration with this ID has a different email address.");
    const matches = withEmail.filter((p) => same(p.full_name) === same(row.name));
    if (!matches.length) return failed("The registration with this ID has a different name.");
    if (matches.length > 1) return failed("More than one person matches this row.");

    const [person] = matches;
    if (taken.has(person.id)) return duplicate("This person is in the file more than once.");
    taken.add(person.id);
    if (person.user_id) {
      if (renew && accountById.get(person.user_id)?.must_change_password) return { action: "RENEW", person, userId: person.user_id };
      return duplicate("Already has an account.");
    }
    // One address is one login, and a login shows one person's records. Guessing whose would show them to somebody else.
    if ((byEmail.get(same(person.email)) ?? []).some((p) => p.id !== person.id && !p.user_id)) return failed("Another participant has the same email address. Each person needs their own.");
    const account = accountByEmail.get(same(person.email));
    if (!account) return { action: "CREATE", person };
    if (account.role !== "PARTICIPANT") return failed("This email address belongs to an organiser's account.");
    return { action: owned.has(account.id) ? "LINK" : "REPLACE", person, userId: account.id };
  };
}

const link = (person: Person, userId: string, temporary: boolean) => call<void>(accountLinks(), "provision_participant", { p_participant_id: person.id, p_user_id: userId, p_temporary: temporary });

/** The email counts as proven from here on, because whoever was only invited couldn't log in with a password. The password is set first, because the database takes any change of password as the person's own choice. */
async function renewPassword(person: Person, userId: string): Promise<string> {
  const password = temporaryPassword();
  const { error } = await accounts().updateUserById(userId, { password, email_confirm: true });
  if (error) throw error;
  await link(person, userId, true);
  return password;
}

/** With `invite` there is no password: the person chooses one through the link in their invitation, which an admin sends afterwards. */
async function carryOut({ action, person, userId }: Plan, invite: boolean): Promise<Pick<AccountResult, "outcome" | "message" | "temporaryPassword">> {
  if (userId && action === "RENEW") return { outcome: "RENEWED", message: "New temporary password.", temporaryPassword: await renewPassword(person, userId) };
  if (userId && action === "LINK") {
    // From when people could sign up. The database accepts it only if it is provably theirs.
    await link(person, userId, false);
    return { outcome: "LINKED", message: "Already had an account. The password is unchanged." };
  }
  const auth = accounts();
  if (userId) {
    // Made by a stranger, or left by a run that was cut short. No participant has it, so a fresh one takes its place.
    const { error } = await auth.deleteUser(userId);
    if (error) throw error;
  }
  const password = invite ? undefined : temporaryPassword();
  const { data, error } = await auth.createUser({ email: person.email ?? "", ...(password ? { password, email_confirm: true } : {}), user_metadata: { full_name: person.full_name } });
  if (error) throw error.code === "email_exists" ? new Problem("DUPLICATE", "This email address already has an account.") : error;
  try {
    await link(person, data.user.id, true);
  } catch (problem) {
    // Don't leave half an account behind.
    await auth.deleteUser(data.user.id);
    throw problem;
  }
  return password ? { outcome: "CREATED", message: "Account created.", temporaryPassword: password } : { outcome: "CREATED", message: "Account created. No invitation sent yet." };
}

/** One answer for each row, in the same order. One that fails doesn't stop the others. */
export async function provisionAccounts(db: SupabaseClient, rows: unknown[], { check, renew, invite }: { check: boolean; renew: boolean; invite: boolean }): Promise<AccountResult[]> {
  if (!check) accounts(); // Says at once when the server has no key.
  const plan = planner(await records(db), renew);
  const planned = rows.map((raw) => {
    const row = accountRow.safeParse(raw);
    if (row.success) return { row: row.data, plan: plan(row.data) };
    const given = (raw ?? {}) as Partial<Record<keyof AccountRow, unknown>>;
    const shown = (value: unknown) => (typeof value === "string" ? value.slice(0, 200) : "");
    return { row: { name: shown(given.name), email: shown(given.email), registrationNumber: shown(given.registrationNumber) }, plan: { outcome: "FAILED" as const, message: row.error.issues.map((i) => i.message).join(" ") } };
  });

  const results: AccountResult[] = [];
  const queue = [...planned.entries()];
  const work = async () => {
    for (let next; (next = queue.shift()); ) {
      const [i, { row, plan: todo }] = next;
      if ("outcome" in todo) results[i] = { ...row, ...todo };
      else if (check) results[i] = { ...row, outcome: "READY", message: todo.action === "RENEW" ? "Gets a new temporary password." : todo.action === "LINK" ? "Has an old account, which will be linked if it is theirs." : "Ready." };
      else {
        try {
          results[i] = { ...row, ...(await carryOut(todo, invite)) };
        } catch (problem) {
          if (!(problem instanceof Problem)) console.error("Making a participant's account failed:", problem);
          results[i] = { ...row, outcome: problem instanceof Problem && problem.code === "DUPLICATE" ? "DUPLICATE" : "FAILED", message: problem instanceof Problem ? problem.message : "The sign-in service had a problem. Upload this row again." };
        }
      }
    }
  };
  await Promise.all(Array.from({ length: 5 }, work));
  return results;
}

/** For someone who lost theirs. Ends every session of the account. */
export async function resetAccount(db: SupabaseClient, participantId: string): Promise<AccountResult> {
  const { people, registrations, profiles } = await records(db);
  const person = people.find((p) => p.id === participantId);
  if (!person) throw new Problem("NOT_FOUND", "This participant doesn't exist.");
  const account = profiles.find((p) => p.id === person.user_id);
  if (account?.role !== "PARTICIPANT") throw new Problem("NOT_FOUND", "This participant has no account yet.");
  return {
    name: person.full_name, email: account.email, registrationNumber: registrations.find((r) => r.participant_id === person.id)?.registration_number ?? "",
    outcome: "RENEWED", message: "New temporary password.", temporaryPassword: await renewPassword(person, account.id),
  };
}
