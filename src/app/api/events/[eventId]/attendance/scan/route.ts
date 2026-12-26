import { requireEventAccess } from "@/lib/auth/require-event-access";
import { checkInByQr } from "@/lib/services/attendance-service";
import { bodyOf, ok, route } from "@/lib/utils/api-response";
import { scan } from "@/lib/validations/attendance";

export const POST = route<{ eventId: string }>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId);
  const { result, message } = await checkInByQr(db, eventId, await bodyOf(request, scan));
  return ok(result, message);
});
