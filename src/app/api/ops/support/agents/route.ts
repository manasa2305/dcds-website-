import { requireAdmin } from "@/lib/auth/require-admin";
import { listAgents } from "@/lib/services/support-service";
import { ok, route } from "@/lib/utils/api-response";

/** Everyone who can be given a ticket, with the categories each staff member handles. */
export const GET = route(async (request) => ok(await listAgents((await requireAdmin(request)).db)));
