import { requireEventAccess } from "@/lib/auth/require-event-access";
import { createGoodie, listGoodies } from "@/lib/services/goodies-service";
import { bodyOf, created, ok, route } from "@/lib/utils/api-response";
import { goodieCreate } from "@/lib/validations/goodies";

type Params = { eventId: string };

export const GET = route<Params>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId);
  return ok(await listGoodies(db, eventId));
});

export const POST = route<Params>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId, { adminOnly: true });
  return created(await createGoodie(db, eventId, await bodyOf(request, goodieCreate)), "Item added.");
});
