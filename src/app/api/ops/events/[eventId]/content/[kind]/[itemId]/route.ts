import { requireEventAccess } from "@/lib/auth/require-event-access";
import { deleteContent, kindOf, saveContent } from "@/lib/services/content-service";
import { bodyOf, idOf, ok, route } from "@/lib/utils/api-response";
import { contentUpdate } from "@/lib/validations/portal";

type Params = { eventId: string; kind: string; itemId: string };

export const PATCH = route<Params>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId, { adminOnly: true });
  const kind = kindOf(params.kind);
  return ok(await saveContent(db, eventId, kind, idOf(params.itemId, "item"), await bodyOf(request, contentUpdate[kind])), "Saved.");
});
export const DELETE = route<Params>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId, { adminOnly: true });
  await deleteContent(db, eventId, kindOf(params.kind), idOf(params.itemId, "item"));
  return new Response(null, { status: 204 });
});
