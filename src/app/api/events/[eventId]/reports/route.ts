import { requireEventAccess } from "@/lib/auth/require-event-access";
import { getReport } from "@/lib/services/report-service";
import { ok, queryOf, route } from "@/lib/utils/api-response";
import { reportQuery } from "@/lib/validations/reports";

export const GET = route<{ eventId: string }>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId);
  return ok(await getReport(db, eventId, queryOf(request, reportQuery)));
});
