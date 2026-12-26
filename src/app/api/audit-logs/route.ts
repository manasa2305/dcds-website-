import { requireAdmin } from "@/lib/auth/require-admin";
import { listAuditLogs } from "@/lib/services/audit-service";
import { ok, queryOf, route } from "@/lib/utils/api-response";
import { auditQuery } from "@/lib/validations/reports";

export const GET = route(async (request) => {
  const { db } = await requireAdmin(request);
  const { data, pagination } = await listAuditLogs(db, queryOf(request, auditQuery));
  return ok(data, undefined, { pagination });
});
