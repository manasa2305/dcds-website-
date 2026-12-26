import { requireParticipant } from "@/lib/auth/require-participant";
import { listAnnouncements } from "@/lib/services/portal-service";
import { ok, route } from "@/lib/utils/api-response";

export const GET = route(async (request) => ok(await listAnnouncements((await requireParticipant(request)).db)));
