import { requireParticipant } from "@/lib/auth/require-participant";
import { call } from "@/lib/services/database";
import { getAnnouncement } from "@/lib/services/portal-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

export const POST = route<{ announcementId: string }>(async (request, params) => {
  const { db } = await requireParticipant(request);
  const id = idOf(params.announcementId, "announcement");
  await call(db, "read_announcement", { p_id: id });
  return ok(await getAnnouncement(db, id));
});
