import { requireParticipant } from "@/lib/auth/require-participant";
import { listPortalEvents } from "@/lib/services/portal-service";
import { ok, route } from "@/lib/utils/api-response";

export const GET = route(async (request) => ok(await listPortalEvents((await requireParticipant(request)).db)));
