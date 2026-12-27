import { requireAdmin } from "@/lib/auth/require-admin";
import { listUnsentEmails } from "@/lib/services/support-service";
import { ok, route } from "@/lib/utils/api-response";

/** Emails that haven't gone out, and whether this server can send any. */
export const GET = route(async (request) => ok(await listUnsentEmails((await requireAdmin(request)).db)));
