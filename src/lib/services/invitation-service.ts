import "server-only";
import type { AuthError, SupabaseClient } from "@supabase/supabase-js";
import { accountLinks } from "@/lib/supabase/admin";
import { Problem } from "@/lib/utils/errors";
import { siteAddress } from "@/lib/utils/site";
import type { InvitationSetup, SendReport } from "@/types/portal";
import { call, read } from "./database";

/**
 * Invitations to set up an account. Supabase Auth makes each link, fills in the template (supabase/templates),
 * sends it through its Custom SMTP and keeps the password. The database remembers whose turn it is, so sending
 * can stop anywhere and go on later. No link or password ever passes through here.
 */
type Claimed = { participant_id: string; user_id: string; email: string; full_name: string; registration_ids: string | null; event_names: string | null };
/** `again`: nothing went out and the person had no part in it, so they stay in line and sending stops. */
type Outcome = { problem: string | null; again?: boolean };

const PER_MINUTE = 60;
const AT_ONCE = 3;
/** One request sends for this long, then says how far it got. */
const WORK_MS = 15_000;
/** This many refusals in a row are about the mail server, and not about the people. */
const GIVE_UP = 3;

/** While testing: only these addresses, or @domains, are ever sent to. */
const testAddresses = () => (process.env.INVITATION_TEST_ADDRESSES ?? "").toLowerCase().split(/[\s,;]+/).filter(Boolean);
export const invitationSetup = (): InvitationSetup => ({ ready: Boolean(siteAddress() && process.env.SUPABASE_SERVICE_ROLE_KEY), testing: testAddresses().length > 0 });

function explain(error: AuthError): Outcome {
  const { code, status, message } = error;
  if (code === "over_email_send_rate_limit" && /after \d+ seconds?/.test(message)) return { problem: "An email went to this address a moment ago. Wait a minute." };
  if (code === "over_email_send_rate_limit" || status === 429) return { problem: "Supabase's hourly email limit is used up. Raise it under Authentication > Rate Limits, or continue in an hour.", again: true };
  if (code === "email_address_not_authorized") return { problem: "Supabase needs Custom SMTP before it can email participants. Set it up under Authentication > Emails > SMTP Settings.", again: true };
  if (code === "email_address_invalid" || code === "validation_failed") return { problem: "Supabase doesn't accept this email address." };
  if (status === 401 || status === 403) return { problem: "Supabase refused the server's key. Check SUPABASE_SERVICE_ROLE_KEY.", again: true };
  if (!status || status === 502 || status === 503 || status === 504) return { problem: "Supabase didn't answer in time, so it may have arrived." };
  return { problem: "The mail server didn't take it. Check the address, then the SMTP settings in Supabase." };
}

async function send(person: Claimed, site: string): Promise<Outcome> {
  const email = person.email.toLowerCase();
  const allowed = testAddresses();
  if (allowed.length && !allowed.some((entry) => (entry.startsWith("@") ? email.endsWith(entry) : email === entry))) return { problem: "Not sent. The server is in test mode, and this isn't a test address." };
  const { auth } = accountLinks();

  // For the template. A person can change their own user_metadata, so nothing here gives them any right: the role that counts is in profiles.
  const data = { full_name: person.full_name, registration_id: person.registration_ids ?? "", event_names: person.event_names ?? "" };
  const known = await auth.admin.updateUserById(person.user_id, { user_metadata: data, app_metadata: { role: "PARTICIPANT", participant_id: person.participant_id } });
  if (known.error) return explain(known.error);

  // The account exists without a proven email, so this makes no second one. It sends a new link and ends the last.
  const { error } = await auth.admin.inviteUserByEmail(email, { data, redirectTo: `${site}/portal/accept-invite` });
  if (!error) return { problem: null };
  if (error.code !== "email_exists") return explain(error);
  // The address is proven already: they opened a link but set no password, or were given a temporary one. Supabase
  // invites nobody twice after that, so they get its password link, which does the same.
  const reset = await auth.resetPasswordForEmail(email, { redirectTo: `${site}/portal/accept-invite` });
  return reset.error ? explain(reset.error) : { problem: null };
}

/** Only puts them in line, as the admin. Sending is sendInvitations. */
export function queueInvitations(db: SupabaseClient, participantIds: string[], again: boolean): Promise<number> {
  if (!invitationSetup().ready) throw new Problem("NOT_IMPLEMENTED", "This server can't send invitations yet. It needs SITE_URL and its service-role key.");
  return call<number>(db, "queue_account_invitations", { p_participant_ids: participantIds, p_again: again });
}

/** Sends the next part of the line. The page asks again while anyone is waiting. */
export async function sendInvitations(db: SupabaseClient): Promise<SendReport> {
  const site = siteAddress();
  if (!site) throw new Problem("NOT_IMPLEMENTED", "This server can't send invitations yet. It needs SITE_URL.");
  const service = accountLinks();
  const end = Date.now() + WORK_MS;
  const report = { sent: 0, failed: 0, problem: null as string | null };
  let refusals = 0;
  while (Date.now() < end && !report.problem) {
    const people = await call<Claimed[]>(service, "claim_account_invitations", { p_limit: AT_ONCE, p_per_minute: PER_MINUTE });
    if (!people.length) break;
    const outcomes = await Promise.all(people.map(async (person) => {
      const outcome = await send(person, site).catch((error: unknown): Outcome => {
        console.error("Sending an invitation failed:", error instanceof Error ? error.message : "unknown");
        return { problem: "Supabase didn't answer, so it may have arrived." };
      });
      await call(service, "finish_account_invitation", { p_participant_id: person.participant_id, p_error: outcome.problem, p_again: outcome.again ?? false });
      return outcome;
    }));
    for (const { problem, again } of outcomes) {
      if (!problem) { report.sent++; refusals = 0; }
      else if (again) report.problem = problem;
      else {
        report.failed++;
        if (!problem.startsWith("Not sent.") && ++refusals >= GIVE_UP) report.problem = `Sending stopped after ${GIVE_UP} failures in a row. The last one: ${problem}`;
      }
    }
  }
  const { count } = await read(db.from("account_invitations").select("participant_id", { count: "exact", head: true }).eq("status", "PENDING"));
  return { ...report, waiting: count };
}
