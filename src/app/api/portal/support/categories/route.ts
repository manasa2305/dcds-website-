import { requireParticipant } from "@/lib/auth/require-participant";
import { getSupportHome } from "@/lib/services/support-service";
import { ok, route } from "@/lib/utils/api-response";

/** The active categories with their questions, and how many files of what size may be sent. */
export const GET = route(async (request) => ok(await getSupportHome((await requireParticipant(request)).db)));
