import { requireParticipant } from "@/lib/auth/require-participant";
import { getMilestones, getPortalEvent } from "@/lib/services/portal-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

type Params = { eventId: string };

export const GET = route<Params>(async (request, params) => {
  const { db } = await requireParticipant(request);
  const eventId = idOf(params.eventId, "event");
  await getPortalEvent(db, eventId);
  return ok(await getMilestones(db, eventId));
});
