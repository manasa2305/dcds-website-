import { requireParticipant } from "@/lib/auth/require-participant";
import { listNotifications } from "@/lib/services/portal-service";
import { ok, route } from "@/lib/utils/api-response";

export const GET = route(async (request) => ok(await listNotifications((await requireParticipant(request)).db)));
