import { requireAdmin } from "@/lib/auth/require-admin";
import { call } from "@/lib/services/database";
import { getPaymentDetail } from "@/lib/services/payment-service";
import { bodyOf, idOf, ok, route } from "@/lib/utils/api-response";
import { rejectInput } from "@/lib/validations/portal";

export const POST = route<{ paymentId: string }>(async (request, params) => {
  const { db } = await requireAdmin(request);
  const id = idOf(params.paymentId, "payment");
  const { reason } = await bodyOf(request, rejectInput);
  await call(db, "review_payment", { p_payment_id: id, p_approve: false, p_reason: reason });
  return ok(await getPaymentDetail(db, id), "Payment rejected.");
});
