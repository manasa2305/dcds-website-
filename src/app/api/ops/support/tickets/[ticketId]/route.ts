import { requireAuth } from "@/lib/auth/require-auth";
import { sendSupportEmails } from "@/lib/services/support-email";
import { changeTicket, getOpsTicket } from "@/lib/services/support-service";
import { bodyOf, idOf, ok, route } from "@/lib/utils/api-response";
import { ticketChanges } from "@/lib/validations/support";

type Params = { ticketId: string };

export const GET = route<Params>(async (request, params) => ok(await getOpsTicket((await requireAuth(request)).db, idOf(params.ticketId, "ticket"))));

/** `status`, `priority` or `assigneeId`. Staff who hand a ticket back may no longer see it, so the ticket isn't in the answer. */
export const PATCH = route<Params>(async (request, params) => {
  const { db } = await requireAuth(request);
  const id = idOf(params.ticketId, "ticket");
  await changeTicket(db, id, await bodyOf(request, ticketChanges));
  sendSupportEmails();
  return ok({ id }, "Ticket changed.");
});
