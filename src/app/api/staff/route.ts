import { requireAdmin } from "@/lib/auth/require-admin";
import { createStaff, listStaff } from "@/lib/services/staff-service";
import { bodyOf, created, ok, route } from "@/lib/utils/api-response";
import { staffInput } from "@/lib/validations/staff";

export const GET = route(async (request) => ok(await listStaff((await requireAdmin(request)).db)));

export const POST = route(async (request) => {
  const { db } = await requireAdmin(request);
  const input = await bodyOf(request, staffInput);
  return created(await createStaff(db, input), input.password ? "Account created." : "Account created. It needs a password before they can sign in.");
});
