import { requireEventAccess } from "@/lib/auth/require-event-access";
import { deleteParticipant, getParticipant, updateParticipant } from "@/lib/services/participant-service";
import { bodyOf, idOf, ok, route } from "@/lib/utils/api-response";
import { participantUpdate } from "@/lib/validations/participants";

type Params = { eventId: string; registrationId: string };

export const GET = route<Params>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId);
  return ok(await getParticipant(db, eventId, idOf(params.registrationId, "participant")));
});

export const PATCH = route<Params>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId, { adminOnly: true });
  const id = idOf(params.registrationId, "participant");
  return ok(await updateParticipant(db, eventId, id, await bodyOf(request, participantUpdate)), "Participant saved.");
});

export const DELETE = route<Params>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId, { adminOnly: true });
  await deleteParticipant(db, eventId, idOf(params.registrationId, "participant"));
  return new Response(null, { status: 204 });
});
