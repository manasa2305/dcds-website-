import { requireAdmin } from "@/lib/auth/require-admin";
import { updateStaff } from "@/lib/services/staff-service";
import { bodyOf, idOf, ok, route } from "@/lib/utils/api-response";
import { staffInput } from "@/lib/validations/staff";

/** `assignedEventIds` is the complete list: events left out of it are unassigned. */
export const PATCH = route<{ staffId: string }>(async (request, params) => {
  const { db } = await requireAdmin(request);
  return ok(await updateStaff(db, idOf(params.staffId, "account"), await bodyOf(request, staffInput)), "Staff member saved.");
});
