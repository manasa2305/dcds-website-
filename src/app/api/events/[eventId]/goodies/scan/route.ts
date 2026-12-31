import { requireEventAccess } from "@/lib/auth/require-event-access";
import { issueByPass } from "@/lib/services/distribution-service";
import { bodyOf, ok, route } from "@/lib/utils/api-response";
import { goodieScan } from "@/lib/validations/goodies";

/** One of an item, for whoever holds the scanned pass. */
export const POST = route<{ eventId: string }>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId);
  const { result, message } = await issueByPass(db, eventId, await bodyOf(request, goodieScan));
  return ok(result, message);
});
