import { requireParticipant } from "@/lib/auth/require-participant";
import { getPortalEvent, getRegistration } from "@/lib/services/portal-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

type Params = { eventId: string };

/** `data` is null for someone who isn't registered. */
export const GET = route<Params>(async (request, params) => {
  const { db } = await requireParticipant(request);
  const eventId = idOf(params.eventId, "event");
  const registration = await getRegistration(db, eventId);
  if (!registration) await getPortalEvent(db, eventId);
  return ok(registration);
});
