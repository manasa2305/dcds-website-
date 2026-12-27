import { requireAdmin } from "@/lib/auth/require-admin";
import { listAccounts, provisionAccounts } from "@/lib/services/account-service";
import { bodyOf, ok, route } from "@/lib/utils/api-response";
import { provisionInput } from "@/lib/validations/accounts";

export const maxDuration = 60;

export const GET = route(async (request) => ok(await listAccounts((await requireAdmin(request)).db)));

/** The answer is the only place a temporary password ever appears. */
export const POST = route(async (request) => {
  const { db } = await requireAdmin(request);
  const { rows, ...options } = await bodyOf(request, provisionInput);
  return ok(await provisionAccounts(db, rows, options));
});
