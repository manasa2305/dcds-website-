import { requireParticipant } from "@/lib/auth/require-participant";
import { getPortalEvent } from "@/lib/services/portal-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

type Params = { eventId: string };

export const GET = route<Params>(async (request, params) => {
  const { db } = await requireParticipant(request);
  return ok(await getPortalEvent(db, idOf(params.eventId, "event")));
});
