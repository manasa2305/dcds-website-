import { listPublicEvents } from "@/lib/services/public-service";
import { ok, route } from "@/lib/utils/api-response";

/** Open to everyone: published events, and announcements about no event in particular. */
export const GET = route(async () => ok(await listPublicEvents()));
