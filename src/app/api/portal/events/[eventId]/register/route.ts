import { requireParticipant } from "@/lib/auth/require-participant";
import { call } from "@/lib/services/database";
import { getRegistration } from "@/lib/services/portal-service";
import { bodyOf, created, idOf, route } from "@/lib/utils/api-response";
import { registrationInput } from "@/lib/validations/portal";

type Params = { eventId: string };

export const POST = route<Params>(async (request, params) => {
  const { db } = await requireParticipant(request);
  const eventId = idOf(params.eventId, "event");
  await call(db, "register_for_event", { p_event_id: eventId, p_input: await bodyOf(request, registrationInput) });
  return created(await getRegistration(db, eventId), "Registration submitted.");
});
