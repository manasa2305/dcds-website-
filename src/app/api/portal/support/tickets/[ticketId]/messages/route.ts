import { requireParticipant } from "@/lib/auth/require-participant";
import { sendSupportEmails } from "@/lib/services/support-email";
import { replyToMyTicket } from "@/lib/services/support-service";
import { bodyOf, created, idOf, route } from "@/lib/utils/api-response";
import { replyInput } from "@/lib/validations/support";

export const POST = route<{ ticketId: string }>(async (request, params) => {
  const { db } = await requireParticipant(request);
  const sent = await replyToMyTicket(db, idOf(params.ticketId, "ticket"), await bodyOf(request, replyInput));
  sendSupportEmails();
  return created(sent, "Reply sent.");
});
