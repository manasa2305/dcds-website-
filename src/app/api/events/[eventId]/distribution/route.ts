import { requireEventAccess } from "@/lib/auth/require-event-access";
import { listDistributions } from "@/lib/services/distribution-service";
import { ok, route } from "@/lib/utils/api-response";

export const GET = route<{ eventId: string }>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId);
  return ok(await listDistributions(db, eventId));
});
