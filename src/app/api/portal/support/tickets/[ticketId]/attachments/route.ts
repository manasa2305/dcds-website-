import { requireParticipant } from "@/lib/auth/require-participant";
import { attachFile } from "@/lib/services/support-service";
import { created, idOf, route } from "@/lib/utils/api-response";

export const POST = route<{ ticketId: string }>(async (request, params) => {
  const { db } = await requireParticipant(request);
  return created(await attachFile(db, idOf(params.ticketId, "ticket"), request), "File added.");
});
