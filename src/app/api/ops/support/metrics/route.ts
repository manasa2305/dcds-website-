import { requireAdmin } from "@/lib/auth/require-admin";
import { getMetrics } from "@/lib/services/support-service";
import { ok, route } from "@/lib/utils/api-response";

export const GET = route(async (request) => ok(await getMetrics((await requireAdmin(request)).db)));
