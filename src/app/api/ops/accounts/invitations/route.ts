import { requireAdmin } from "@/lib/auth/require-admin";
import { invitationSetup, queueInvitations } from "@/lib/services/invitation-service";
import { bodyOf, ok, route } from "@/lib/utils/api-response";
import { invitationInput } from "@/lib/validations/accounts";

export const GET = route(async (request) => {
  await requireAdmin(request);
  return ok(invitationSetup());
});

/** Puts people in line. Nothing is sent until /send is called. */
export const POST = route(async (request) => {
  const { db } = await requireAdmin(request);
  const { participantIds, again } = await bodyOf(request, invitationInput);
  return ok({ queued: await queueInvitations(db, participantIds, again) });
});
