import { requireAdmin } from "@/lib/auth/require-admin";
import { call } from "@/lib/services/database";
import { getPaymentDetail } from "@/lib/services/payment-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

export const POST = route<{ paymentId: string }>(async (request, params) => {
  const { db } = await requireAdmin(request);
  const id = idOf(params.paymentId, "payment");
  await call(db, "review_payment", { p_payment_id: id, p_approve: true });
  return ok(await getPaymentDetail(db, id), "Payment approved.");
});
