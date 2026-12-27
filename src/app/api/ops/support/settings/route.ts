import { requireAdmin } from "@/lib/auth/require-admin";
import { getSettings, saveSettings } from "@/lib/services/support-service";
import { bodyOf, ok, route } from "@/lib/utils/api-response";
import { supportSettingsInput } from "@/lib/validations/support";

export const GET = route(async (request) => ok(await getSettings((await requireAdmin(request)).db)));
export const PATCH = route(async (request) => {
  const { db } = await requireAdmin(request);
  return ok(await saveSettings(db, await bodyOf(request, supportSettingsInput)), "Saved.");
});
