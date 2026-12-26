import { requireParticipant } from "@/lib/auth/require-participant";
import { call } from "@/lib/services/database";
import { ok, route } from "@/lib/utils/api-response";

/** Marks all of the caller's notifications as read. */
export const POST = route(async (request) => {
  const { db } = await requireParticipant(request);
  return ok({ marked: await call<number>(db, "mark_notifications_read") });
});
