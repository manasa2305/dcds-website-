import { requireEventAccess } from "@/lib/auth/require-event-access";
import { updateGoodie } from "@/lib/services/goodies-service";
import { bodyOf, idOf, ok, route } from "@/lib/utils/api-response";
import { goodieUpdate } from "@/lib/validations/goodies";

export const PATCH = route<{ eventId: string; goodieId: string }>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId, { adminOnly: true });
  return ok(await updateGoodie(db, eventId, idOf(params.goodieId, "item"), await bodyOf(request, goodieUpdate)), "Item saved.");
});
