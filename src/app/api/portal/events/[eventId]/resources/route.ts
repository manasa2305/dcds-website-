import { requireParticipant } from "@/lib/auth/require-participant";
import { getResources, getPortalEvent } from "@/lib/services/portal-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

type Params = { eventId: string };

/** Each resource says who it is for. The database leaves out the ones that aren't for the caller. */
export const GET = route<Params>(async (request, params) => {
  const { db } = await requireParticipant(request);
  const eventId = idOf(params.eventId, "event");
  await getPortalEvent(db, eventId);
  return ok(await getResources(db, eventId));
});
