import { requireEventAccess } from "@/lib/auth/require-event-access";
import { uploadPoster } from "@/lib/services/content-service";
import { created, route } from "@/lib/utils/api-response";

type Params = { eventId: string };

/** A form with `poster`, the picture. It takes the place of the one before. To remove it, set `bannerUrl` to null in the settings. */
export const POST = route<Params>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId, { adminOnly: true });
  return created(await uploadPoster(db, eventId, request), "Poster saved.");
});
