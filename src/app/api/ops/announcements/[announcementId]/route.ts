import { requireAuth } from "@/lib/auth/require-auth";
import { saveAnnouncement } from "@/lib/services/content-service";
import { bodyOf, idOf, ok, route } from "@/lib/utils/api-response";
import { announcementInput } from "@/lib/validations/portal";

export const PATCH = route<{ announcementId: string }>(async (request, params) => {
  const { db } = await requireAuth(request);
  return ok(await saveAnnouncement(db, idOf(params.announcementId, "announcement"), await bodyOf(request, announcementInput.partial())), "Announcement saved.");
});
