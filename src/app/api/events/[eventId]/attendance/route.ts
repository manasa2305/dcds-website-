import { requireEventAccess } from "@/lib/auth/require-event-access";
import { attendanceSummary, listAttendance } from "@/lib/services/attendance-service";
import { route } from "@/lib/utils/api-response";

export const GET = route<{ eventId: string }>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId);
  const [data, summary] = await Promise.all([listAttendance(db, eventId), attendanceSummary(db, eventId)]);
  return Response.json({ success: true, data, summary, message: "Done." }, { headers: { "Cache-Control": "no-store" } });
});
