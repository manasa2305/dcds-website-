import { requireEventAccess } from "@/lib/auth/require-event-access";
import { createParticipant, listParticipants } from "@/lib/services/participant-service";
import { bodyOf, created, ok, queryOf, route } from "@/lib/utils/api-response";
import { participantCreate, participantQuery } from "@/lib/validations/participants";

type Params = { eventId: string };

export const GET = route<Params>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId);
  const { data, pagination } = await listParticipants(db, eventId, queryOf(request, participantQuery));
  return ok(data, undefined, { pagination });
});

export const POST = route<Params>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId, { adminOnly: true });
  return created(await createParticipant(db, eventId, await bodyOf(request, participantCreate)), "Participant registered.");
});
