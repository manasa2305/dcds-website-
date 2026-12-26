import { requireAuth } from "@/lib/auth/require-auth";
import { ok, route } from "@/lib/utils/api-response";

export const GET = route(async (request) => ok((await requireAuth(request)).user));
