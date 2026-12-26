import { requireAdmin } from "@/lib/auth/require-admin";
import { listPayments } from "@/lib/services/payment-service";
import { ok, queryOf, route } from "@/lib/utils/api-response";
import { paymentQuery } from "@/lib/validations/portal";

export const GET = route(async (request) => {
  const { db } = await requireAdmin(request);
  return ok(await listPayments(db, queryOf(request, paymentQuery)));
});
