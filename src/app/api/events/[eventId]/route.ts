import { requireEventAccess } from "@/lib/auth/require-event-access";
import { getEvent, updateEvent } from "@/lib/services/event-service";
import { bodyOf, ok, route } from "@/lib/utils/api-response";
import { eventUpdate } from "@/lib/validations/events";

type Params = { eventId: string };

export const GET = route<Params>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId);
  return ok(await getEvent(db, eventId));
});

/** There is no DELETE: set the status to CANCELLED, so that the records survive. */
export const PATCH = route<Params>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId, { adminOnly: true });
  return ok(await updateEvent(db, eventId, await bodyOf(request, eventUpdate)), "Event saved.");
});
