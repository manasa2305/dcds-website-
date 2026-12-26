import { requireAuth } from "@/lib/auth/require-auth";
import { checkEventAccess } from "@/lib/auth/require-event-access";
import { eventStats, overallStats } from "@/lib/services/dashboard-service";
import { ok, queryOf, route } from "@/lib/utils/api-response";
import { statsQuery } from "@/lib/validations/events";

/** With ?eventId, the figures for that event. Without, the totals across every event the caller may open. */
export const GET = route(async (request) => {
  const caller = await requireAuth(request);
  const { eventId } = queryOf(request, statsQuery);
  if (!eventId) return ok(await overallStats(caller.db));
  return ok(await eventStats(caller.db, await checkEventAccess(caller, eventId)));
});
