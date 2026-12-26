import { requireParticipant } from "@/lib/auth/require-participant";
import { receiptUrl } from "@/lib/services/payment-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

/** An address for the caller's own receipt that works for a minute. */
export const GET = route<{ paymentId: string }>(async (request, params) => {
  const { db } = await requireParticipant(request);
  return ok({ url: await receiptUrl(db, idOf(params.paymentId, "receipt")) });
});
