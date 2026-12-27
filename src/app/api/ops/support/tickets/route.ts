import { requireAuth } from "@/lib/auth/require-auth";
import { sendSupportEmails } from "@/lib/services/support-email";
import { listOpsTickets } from "@/lib/services/support-service";
import { ok, route } from "@/lib/utils/api-response";

/** Every ticket for an admin. For staff, the ones they handle. The queue is looked at often, so it also gives missed emails another try. */
export const GET = route(async (request) => {
  const { db, user } = await requireAuth(request);
  const tickets = await listOpsTickets(db, user.role === "ADMIN");
  sendSupportEmails();
  return ok(tickets);
});
