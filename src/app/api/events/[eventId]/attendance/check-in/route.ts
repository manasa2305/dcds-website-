import { requireEventAccess } from "@/lib/auth/require-event-access";
import { checkIn } from "@/lib/services/attendance-service";
import { bodyOf, ok, route } from "@/lib/utils/api-response";
import { checkIn as body } from "@/lib/validations/attendance";

export const POST = route<{ eventId: string }>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId);
  const { result, message } = await checkIn(db, eventId, await bodyOf(request, body));
  return ok(result, message);
});
