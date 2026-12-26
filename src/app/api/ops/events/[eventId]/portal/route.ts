import { requireEventAccess } from "@/lib/auth/require-event-access";
import { getSettings, saveSettings } from "@/lib/services/content-service";
import { bodyOf, ok, route } from "@/lib/utils/api-response";
import { settingsUpdate } from "@/lib/validations/portal";

type Params = { eventId: string };

export const GET = route<Params>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId);
  return ok(await getSettings(db, eventId));
});
export const PATCH = route<Params>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId, { adminOnly: true });
  return ok(await saveSettings(db, eventId, await bodyOf(request, settingsUpdate)), "Portal settings saved.");
});
