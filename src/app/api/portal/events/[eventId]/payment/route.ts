import { requireParticipant } from "@/lib/auth/require-participant";
import { getPayment } from "@/lib/services/payment-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

type Params = { eventId: string };

export const GET = route<Params>(async (request, params) => {
  const { db } = await requireParticipant(request);
  return ok(await getPayment(db, idOf(params.eventId, "event")));
});
