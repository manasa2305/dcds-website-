import { requireAdmin } from "@/lib/auth/require-admin";
import { setAgent } from "@/lib/services/support-service";
import { bodyOf, idOf, ok, route } from "@/lib/utils/api-response";
import { agentInput } from "@/lib/validations/support";

export const PATCH = route<{ staffId: string }>(async (request, params) => {
  const { db } = await requireAdmin(request);
  const id = idOf(params.staffId, "staff member");
  await setAgent(db, id, (await bodyOf(request, agentInput)).categoryIds);
  return ok({ id }, "Saved.");
});
