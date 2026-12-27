import { requireParticipant } from "@/lib/auth/require-participant";
import { requireRegistration } from "@/lib/services/portal-service";
import { issueRotatingQrToken } from "@/lib/services/qr-token-service";
import { idOf, ok, route } from "@/lib/utils/api-response";

/** Rotates the signed-in participant's own QR pass for the given event. */
const rotate = async (request: Request, params: { eventId: string }) => {
  const { db } = await requireParticipant(request);
  const eventId = idOf(params.eventId, "event");
  const registration = await requireRegistration(db, eventId);
  const token = await issueRotatingQrToken(db, registration.id, 60);
  return ok(token, "Fresh rotating QR pass issued.");
};

export const GET = route<{ eventId: string }>(rotate);
export const POST = route<{ eventId: string }>(rotate);
