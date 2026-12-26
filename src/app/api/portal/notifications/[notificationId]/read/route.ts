import { requireParticipant } from "@/lib/auth/require-participant";
import { call } from "@/lib/services/database";
import { idOf, ok, route } from "@/lib/utils/api-response";
import { Problem } from "@/lib/utils/errors";

export const PATCH = route<{ notificationId: string }>(async (request, params) => {
  const { db } = await requireParticipant(request);
  const marked = await call<number>(db, "mark_notifications_read", { p_id: idOf(params.notificationId, "notification") });
  if (!marked) throw new Problem("NOT_FOUND", "This notification doesn't exist.");
  return ok({ marked });
});
