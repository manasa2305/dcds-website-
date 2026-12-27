import { requireAdmin } from "@/lib/auth/require-admin";
import { sendInvitations } from "@/lib/services/invitation-service";
import { ok, route } from "@/lib/utils/api-response";

export const maxDuration = 60;

export const POST = route(async (request) => ok(await sendInvitations((await requireAdmin(request)).db)));
