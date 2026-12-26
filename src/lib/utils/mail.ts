type AuthError = { code?: string; status?: number; message: string };

/**
 * Why Supabase wouldn't send an email, in words for the person waiting for it. Undefined when the
 * failure has nothing to do with email or limits. "over_email_send_rate_limit" means two things:
 * this address was written to a moment ago, or the whole project has used up its emails for the hour.
 */
export function mailProblem({ code, status, message }: AuthError): string | undefined {
  if (code === "over_email_send_rate_limit" && /after \d+ seconds?/.test(message)) return "An email was sent to this address a moment ago. Wait a minute before asking for another.";
  if (code === "over_email_send_rate_limit" || code === "email_address_not_authorized" || /^error sending/i.test(message)) return "This site can't send emails right now. Try again in an hour, or tell the organisers.";
  if (status === 429) return "Too many attempts. Wait a few minutes and try again.";
}
