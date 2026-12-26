import { requireParticipant } from "@/lib/auth/require-participant";
import { call } from "@/lib/services/database";
import { getProfile } from "@/lib/services/portal-service";
import { bodyOf, ok, route } from "@/lib/utils/api-response";
import { profileUpdate } from "@/lib/validations/portal";

export const GET = route(async (request) => ok(await getProfile((await requireParticipant(request)).db)));

export const PATCH = route(async (request) => {
  const { db } = await requireParticipant(request);
  await call(db, "update_my_profile", { p_input: await bodyOf(request, profileUpdate) });
  return ok(await getProfile(db), "Profile saved.");
});
