import { requireParticipant } from "@/lib/auth/require-participant";
import { sendSupportEmails } from "@/lib/services/support-email";
import { createTicket, listMyTickets } from "@/lib/services/support-service";
import { bodyOf, created, ok, route } from "@/lib/utils/api-response";
import { ticketInput } from "@/lib/validations/support";

export const GET = route(async (request) => ok(await listMyTickets((await requireParticipant(request)).db)));

/** Files follow one by one, once the ticket exists. Sending the same `requestId` again gives the same ticket. */
export const POST = route(async (request) => {
  const { db } = await requireParticipant(request);
  const ticket = await createTicket(db, await bodyOf(request, ticketInput));
  sendSupportEmails();
  return created(ticket, "Ticket submitted.");
});
