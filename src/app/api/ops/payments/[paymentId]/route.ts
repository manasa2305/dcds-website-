import { requireAdmin } from "@/lib/auth/require-admin";
import { getPaymentDetail } from "@/lib/services/payment-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

/** With every earlier receipt, and an address for this one that works for a minute. */
export const GET = route<{ paymentId: string }>(async (request, params) => {
  const { db } = await requireAdmin(request);
  return ok(await getPaymentDetail(db, idOf(params.paymentId, "payment")));
});
