import { requireEventAccess } from "@/lib/auth/require-event-access";
import { importParticipants } from "@/lib/services/participant-service";
import { bodyOf, ok, route } from "@/lib/utils/api-response";
import { participantImport } from "@/lib/validations/participants";

/** Reading the CSV file is Person 3's, in src/lib/csv. This stores the rows it produces. */
export const POST = route<{ eventId: string }>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId, { adminOnly: true });
  const result = await importParticipants(db, eventId, (await bodyOf(request, participantImport)).participants);
  return ok(result, `${result.imported} of ${result.total} participants imported.`);
});
