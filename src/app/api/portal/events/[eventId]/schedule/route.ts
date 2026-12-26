import { requireParticipant } from "@/lib/auth/require-participant";
import { getSchedule, requireRegistration } from "@/lib/services/portal-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

type Params = { eventId: string };

/** Only for people registered for the event. */
export const GET = route<Params>(async (request, params) => {
  const { db } = await requireParticipant(request);
  const eventId = idOf(params.eventId, "event");
  await requireRegistration(db, eventId);
  return ok(await getSchedule(db, eventId));
});
