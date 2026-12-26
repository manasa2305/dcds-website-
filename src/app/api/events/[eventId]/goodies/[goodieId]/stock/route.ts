import { requireEventAccess } from "@/lib/auth/require-event-access";
import { adjustStock } from "@/lib/services/goodies-service";
import { bodyOf, idOf, ok, route } from "@/lib/utils/api-response";
import { stockChange } from "@/lib/validations/goodies";

export const POST = route<{ eventId: string; goodieId: string }>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId, { adminOnly: true });
  const { quantity, reason } = await bodyOf(request, stockChange);
  return ok(await adjustStock(db, eventId, idOf(params.goodieId, "item"), quantity, reason), "Stock changed.");
});
