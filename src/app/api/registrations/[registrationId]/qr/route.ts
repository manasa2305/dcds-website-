import { getUser } from "@/lib/auth/get-user";
import { issueRotatingQrToken } from "@/lib/services/qr-token-service";
import { idOf, ok, route } from "@/lib/utils/api-response";
import { Problem } from "@/lib/utils/errors";

/**
 * Issues a fresh short-lived rotating one-time QR pass for a registration.
 * Authorization (owning participant, admin, or assigned event staff) is enforced
 * in PostgreSQL by `public.issue_qr_token`.
 */
const issue = async (request: Request, params: { registrationId: string }) => {
  const caller = await getUser(request);
  if (!caller) throw new Problem("UNAUTHENTICATED", "Your session has ended. Sign in again.");
  const registrationId = idOf(params.registrationId, "registration");
  const token = await issueRotatingQrToken(caller.db, registrationId, 60);
  return ok(token, "Fresh QR pass issued.");
};

export const GET = route<{ registrationId: string }>(issue);
export const POST = route<{ registrationId: string }>(issue);
