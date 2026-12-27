import { requireAdmin } from "@/lib/auth/require-admin";
import { sendSupportEmails } from "@/lib/services/support-email";
import { retryEmail } from "@/lib/services/support-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

export const POST = route<{ emailId: string }>(async (request, params) => {
  const { db } = await requireAdmin(request);
  const id = idOf(params.emailId, "email");
  await retryEmail(db, id);
  sendSupportEmails();
  return ok({ id }, "Trying again.");
});
