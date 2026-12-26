import { requireParticipant } from "@/lib/auth/require-participant";
import { uploadReceipt } from "@/lib/services/payment-service";
import { created, idOf, route } from "@/lib/utils/api-response";

type Params = { eventId: string };

/** A form with `receipt`, the file, and an optional `reference`. The registration is found from the person signed in. */
export const POST = route<Params>(async (request, params) => {
  const { db, user } = await requireParticipant(request);
  return created(await uploadReceipt(db, user.id, idOf(params.eventId, "event"), request), "Receipt uploaded. The organisers will check it.");
});
