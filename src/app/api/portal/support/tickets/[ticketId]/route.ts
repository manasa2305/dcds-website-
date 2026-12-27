import { requireParticipant } from "@/lib/auth/require-participant";
import { getMyTicket } from "@/lib/services/support-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

export const GET = route<{ ticketId: string }>(async (request, params) => ok(await getMyTicket((await requireParticipant(request)).db, idOf(params.ticketId, "ticket"))));
