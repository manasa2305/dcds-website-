import { getPublicEvent } from "@/lib/services/public-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

/** Open to everyone: one published event with what its organisers have released to the public. */
export const GET = route<{ eventId: string }>(async (_request, params) => ok(await getPublicEvent(idOf(params.eventId, "event"))));
