import { requireParticipant } from "@/lib/auth/require-participant";
import { getPass } from "@/lib/services/portal-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

/** What the QR code holds for the next few seconds. */
export const GET = route<{ eventId: string }>(async (request, params) => {
  const { db } = await requireParticipant(request);
  return ok(await getPass(db, idOf(params.eventId, "event")));
});
