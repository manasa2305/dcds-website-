/**
 * Gives the participants that organisers imported their accounts, and writes the logins to a file
 * for you to send. It sends nothing itself. Run it on your own computer: it uses the service-role key.
 *
 *   npm run participants:accounts -- --event "Event name"     one event (or its ID)
 *   npm run participants:accounts -- --all                    every event
 *   npm run participants:accounts -- --all --dry-run          only say what would happen
 *   npm run participants:accounts -- --reset a@example.com    a new temporary password for one person
 *
 * Run it again after every import: whoever has an account already is left alone.
 */
import { randomInt } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import Papa from "papaparse";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

function stop(message) {
  console.error(message);
  process.exit(1);
}
const usage = 'Use: npm run participants:accounts -- --event "Event name" | --all | --reset someone@example.com   (add --dry-run to only look)';
let options;
try {
  options = parseArgs({ options: { event: { type: "string" }, all: { type: "boolean" }, reset: { type: "string" }, "dry-run": { type: "boolean" }, out: { type: "string", default: "credentials" } } }).values;
} catch {
  stop(usage);
}
if (!url || !key) stop("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
if ([options.event, options.all, options.reset].filter(Boolean).length !== 1) stop(usage);

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const { admin } = supabase.auth;
const must = ({ data, error }, what) => (error ? stop(`Couldn't ${what}. Have all the migrations been applied? (${error.message})`) : data);
async function all(query) {
  const rows = [];
  for (;;) {
    const page = must(await query().range(rows.length, rows.length + 999), "read the participants");
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

/** Twelve characters that can't be mistaken for each other, such as "kfm4-xw7q-t2hd". Always has a letter and a number. */
function temporaryPassword() {
  const letters = "abcdefghjkmnpqrstuvwxyz";
  const digits = "23456789";
  for (;;) {
    const text = Array.from({ length: 12 }, () => (letters + digits)[randomInt(letters.length + digits.length)]).join("");
    if (/[a-z]/.test(text) && /\d/.test(text)) return text.match(/.{4}/g).join("-");
  }
}

function save(logins) {
  mkdirSync(options.out, { recursive: true });
  const file = join(options.out, `logins-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.csv`);
  writeFileSync(file, `\uFEFF${Papa.unparse(logins, { columns: ["name", "email", "temporary_password", "note"], escapeFormulae: true })}\n`, { mode: 0o600, flag: "wx" });
  console.log(`\nThe logins are in ${file}. Send each person only their own, then delete the file.`);
}
const link = (participant, user, temporary) => supabase.rpc("provision_participant", { p_participant_id: participant, p_user_id: user, p_temporary: temporary });

if (options.reset) {
  const email = options.reset.trim().toLowerCase();
  const profile = must(await supabase.from("profiles").select("id, role").eq("email", email).maybeSingle(), "look for the account");
  const person = profile && must(await supabase.from("participants").select("id, full_name").eq("user_id", profile.id).maybeSingle(), "look for the participant");
  if (!person || profile.role !== "PARTICIPANT") stop(`${email} has no participant account.`);
  if (options["dry-run"]) stop(`${person.full_name} would get a new temporary password.`);
  const password = temporaryPassword();
  // This also ends every session of the account.
  must(await admin.updateUserById(profile.id, { password, email_confirm: true }), "set the password");
  must(await link(person.id, profile.id, true), "mark the password as temporary");
  save([{ name: person.full_name, email, temporary_password: password, note: "" }]);
  process.exit(0);
}

let eventId;
if (options.event) {
  const events = must(await supabase.from("events").select("id, name"), "read the events");
  const found = events.filter((e) => e.id === options.event || e.name.toLowerCase() === options.event.trim().toLowerCase());
  if (found.length !== 1) stop(`${found.length ? "More than one event has" : "No event has"} that name. Use an ID:\n${events.map((e) => `  ${e.id}  ${e.name}`).join("\n")}`);
  eventId = found[0].id;
}

const [registrations, people, profiles] = await Promise.all([
  all(() => { const q = supabase.from("event_registrations").select("participant_id").neq("registration_status", "CANCELLED").order("id"); return eventId ? q.eq("event_id", eventId) : q; }),
  all(() => supabase.from("participants").select("id, full_name, email, user_id, from_account").order("id")),
  all(() => supabase.from("profiles").select("id, email, role").order("id")),
]);
const wanted = new Set(registrations.map((r) => r.participant_id));
const chosen = people.filter((p) => wanted.has(p.id) && (p.user_id || !p.from_account));
const accounts = new Map(profiles.map((p) => [p.email.toLowerCase(), p]));
const owners = new Map(people.filter((p) => p.user_id).map((p) => [p.user_id, p]));
// Records of deleted accounts from when people signed up themselves are nobody else's.
const byEmail = Map.groupBy(people.filter((p) => p.email && !p.from_account), (p) => p.email.toLowerCase());

const logins = [];
const skipped = [];
const had = chosen.filter((p) => p.user_id).length;
const work = [];
for (const person of chosen.filter((p) => !p.user_id)) {
  const email = person.email?.toLowerCase();
  const account = accounts.get(email);
  const others = (byEmail.get(email) ?? []).filter((p) => p.id !== person.id && !p.user_id);
  if (!email) skipped.push([person, "no email address"]);
  // One address is one login, and a login shows one person's records. Guessing whose would show them to somebody else.
  else if (others.length) skipped.push([person, `the same email is used by ${others.map((p) => p.full_name).join(", ")}. Give each person their own address, or the same spelling of the name if it is one person`]);
  else if (account && account.role !== "PARTICIPANT") skipped.push([person, "this email belongs to an organiser's account"]);
  else work.push({ person, email, account });
}

async function provision({ person, email, account }) {
  if (account && owners.has(account.id)) {
    // Someone who signed up when that was possible. They keep their password, if the account is provably theirs.
    const { error } = await link(person.id, account.id, false);
    if (error) skipped.push([person, `${error.message} If that account is an old one of theirs, delete it in Supabase under Authentication, and run this again`]);
    else logins.push({ name: person.full_name, email, temporary_password: "", note: "Already has an account. The password is unchanged." });
    return;
  }
  if (account) {
    // Made by a stranger or left by a run that was cut short. Nothing hangs on it, so a fresh one takes its place.
    const { error } = await admin.deleteUser(account.id);
    if (error) return void skipped.push([person, error.message]);
  }
  const password = temporaryPassword();
  const made = await admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: person.full_name } });
  if (made.error) return void skipped.push([person, made.error.message]);
  const { error } = await link(person.id, made.data.user.id, true);
  if (error) {
    await admin.deleteUser(made.data.user.id);
    return void skipped.push([person, error.message]);
  }
  logins.push({ name: person.full_name, email, temporary_password: password, note: "" });
}

if (options["dry-run"]) console.log(`${work.length} ${work.length === 1 ? "person" : "people"} would get an account.`);
else {
  const queue = [...work];
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let job; (job = queue.shift()); ) await provision(job);
  }));
  console.log(`${logins.length} ${logins.length === 1 ? "account" : "accounts"} ready.`);
}
console.log(`${had} already had one.`);
if (skipped.length) console.log(`\n${skipped.length} left out:\n${skipped.map(([p, why]) => `  ${p.full_name}${p.email ? ` <${p.email}>` : ""}: ${why}`).join("\n")}`);
if (logins.length) save(logins.sort((a, b) => a.name.localeCompare(b.name)));
