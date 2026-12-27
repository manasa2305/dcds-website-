import { requireAdmin } from "@/lib/auth/require-admin";
import { listCategories, saveCategory } from "@/lib/services/support-service";
import { bodyOf, created, ok, route } from "@/lib/utils/api-response";
import { categoryInput } from "@/lib/validations/support";

export const GET = route(async (request) => ok(await listCategories((await requireAdmin(request)).db)));

export const POST = route(async (request) => {
  const { db } = await requireAdmin(request);
  return created(await saveCategory(db, null, await bodyOf(request, categoryInput)), "Category created.");
});
