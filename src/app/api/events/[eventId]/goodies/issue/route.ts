import { requireEventAccess } from "@/lib/auth/require-event-access";
import { issueGoodie } from "@/lib/services/distribution-service";
import { bodyOf, created, ok, route } from "@/lib/utils/api-response";
import { goodieIssue } from "@/lib/validations/goodies";

export const POST = route<{ eventId: string }>(async (request, params) => {
  const { db, eventId } = await requireEventAccess(request, params.eventId);
  const { repeated, distribution } = await issueGoodie(db, eventId, await bodyOf(request, goodieIssue));
  return repeated ? ok(distribution, "Already issued by this request. Nothing more was given out.") : created(distribution, "Issued.");
});
