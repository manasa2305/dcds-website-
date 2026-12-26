import { requireParticipant } from "@/lib/auth/require-participant";
import { uploadReceipt } from "@/lib/services/payment-service";
import { created, idOf, route } from "@/lib/utils/api-response";

type Params = { eventId: string };

/** The same as `receipt`, but only after a rejection. */
export const POST = route<Params>(async (request, params) => {
  const { db, user } = await requireParticipant(request);
  return created(await uploadReceipt(db, user.id, idOf(params.eventId, "event"), request, { afterRejection: true }), "Receipt uploaded. The organisers will check it.");
});
