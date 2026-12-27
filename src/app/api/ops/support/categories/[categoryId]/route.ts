import { requireAdmin } from "@/lib/auth/require-admin";
import { saveCategory } from "@/lib/services/support-service";
import { bodyOf, idOf, ok, route } from "@/lib/utils/api-response";
import { categoryInput } from "@/lib/validations/support";

/** Replaces the category and its questions. Tickets keep the questions they were asked. */
export const PATCH = route<{ categoryId: string }>(async (request, params) => {
  const { db } = await requireAdmin(request);
  return ok(await saveCategory(db, idOf(params.categoryId, "category"), await bodyOf(request, categoryInput)), "Category saved.");
});
