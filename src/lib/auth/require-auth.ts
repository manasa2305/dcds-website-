import "server-only";
import { Problem } from "@/lib/utils/errors";
import { getUser, type Caller } from "./get-user";

/** Lets in admins and staff. Participants have endpoints of their own under /api/portal. */
export async function requireAuth(request: Request): Promise<Caller> {
  const caller = await getUser(request);
  if (!caller) throw new Problem("UNAUTHENTICATED", "Your session has ended. Sign in again.");
  const { user, db } = caller;
  if (user.role === "PARTICIPANT") throw new Problem("FORBIDDEN", "This is for organisers. Your account is for the participant portal.");
  return { db, user: { ...user, role: user.role } };
}
