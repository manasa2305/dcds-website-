import { requireParticipant } from "@/lib/auth/require-participant";
import { getDashboard } from "@/lib/services/portal-service";
import { ok, route } from "@/lib/utils/api-response";

export const GET = route(async (request) => ok(await getDashboard((await requireParticipant(request)).db)));
