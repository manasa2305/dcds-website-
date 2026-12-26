import { requireAuth } from "@/lib/auth/require-auth";
import { archiveAnnouncement } from "@/lib/services/content-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

export const POST = route<{ announcementId: string }>(async (request, params) => {
  const { db } = await requireAuth(request);
  return ok(await archiveAnnouncement(db, idOf(params.announcementId, "announcement")), "Announcement archived.");
});
