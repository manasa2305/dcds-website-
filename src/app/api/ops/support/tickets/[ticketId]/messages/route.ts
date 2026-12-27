import { requireAuth } from "@/lib/auth/require-auth";
import { sendSupportEmails } from "@/lib/services/support-email";
import { answerTicket } from "@/lib/services/support-service";
import { bodyOf, created, idOf, route } from "@/lib/utils/api-response";
import { answerInput } from "@/lib/validations/support";

/** A reply, or with `internal` a note that the participant never sees. `status` changes the ticket together with the reply. */
export const POST = route<{ ticketId: string }>(async (request, params) => {
  const { db } = await requireAuth(request);
  const input = await bodyOf(request, answerInput);
  const sent = await answerTicket(db, idOf(params.ticketId, "ticket"), input);
  sendSupportEmails();
  return created(sent, input.internal ? "Note added." : "Reply sent.");
});
