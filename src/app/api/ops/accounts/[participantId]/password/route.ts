import { requireAdmin } from "@/lib/auth/require-admin";
import { resetAccount } from "@/lib/services/account-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

export const POST = route<{ participantId: string }>(async (request, { participantId }) => {
  const { db } = await requireAdmin(request);
  return ok(await resetAccount(db, idOf(participantId, "participant")), "New temporary password made.");
});
