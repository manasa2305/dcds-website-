import { requireAuth } from "@/lib/auth/require-auth";
import { listOpsAnnouncements, saveAnnouncement } from "@/lib/services/content-service";
import { bodyOf, created, ok, route } from "@/lib/utils/api-response";
import { announcementInput } from "@/lib/validations/portal";

export const GET = route(async (request) => {
  const { db, user } = await requireAuth(request);
  return ok(await listOpsAnnouncements(db, user));
});

/** Admins, and staff an admin has allowed to write for the event. The database checks which. */
export const POST = route(async (request) => {
  const { db } = await requireAuth(request);
  return created(await saveAnnouncement(db, null, await bodyOf(request, announcementInput)), "Draft saved.");
});
