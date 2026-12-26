import { requireParticipant } from "@/lib/auth/require-participant";
import { getAnnouncement } from "@/lib/services/portal-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

export const GET = route<{ announcementId: string }>(async (request, params) => {
  const { db } = await requireParticipant(request);
  return ok(await getAnnouncement(db, idOf(params.announcementId, "announcement")));
});
