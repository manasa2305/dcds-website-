import { requireAuth } from "@/lib/auth/require-auth";
import { publishAnnouncement } from "@/lib/services/content-service";
import { bodyOf, idOf, ok, route } from "@/lib/utils/api-response";
import { publishInput } from "@/lib/validations/portal";

/** `publishAt` schedules it. Without one it is published now. */
export const POST = route<{ announcementId: string }>(async (request, params) => {
  const { db } = await requireAuth(request);
  const { publishAt } = await bodyOf(request, publishInput);
  return ok(await publishAnnouncement(db, idOf(params.announcementId, "announcement"), publishAt), publishAt ? "Announcement scheduled." : "Announcement published.");
});
