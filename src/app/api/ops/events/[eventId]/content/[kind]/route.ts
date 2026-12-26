import { requireEventAccess } from "@/lib/auth/require-event-access";
import { kindOf, listContent, reorderContent, saveContent } from "@/lib/services/content-service";
import { bodyOf, created, ok, route } from "@/lib/utils/api-response";
import { contentCreate, reorderInput } from "@/lib/validations/portal";

/** `kind` is milestones, schedule, resources or rules. */
type Params = { eventId: string; kind: string };

export const GET = route<Params>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId);
  return ok(await listContent(db, eventId, kindOf(params.kind)));
});
export const POST = route<Params>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId, { adminOnly: true });
  const kind = kindOf(params.kind);
  return created(await saveContent(db, eventId, kind, null, await bodyOf(request, contentCreate[kind])), "Saved.");
});
/** Puts the items in the order of the IDs sent. */
export const PATCH = route<Params>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId, { adminOnly: true });
  return ok(await reorderContent(db, eventId, kindOf(params.kind), (await bodyOf(request, reorderInput)).ids), "Order saved.");
});
