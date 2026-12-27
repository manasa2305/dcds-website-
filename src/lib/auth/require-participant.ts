import "server-only";
import { call } from "@/lib/services/database";
import { Problem } from "@/lib/utils/errors";
import { getUser, type AnyCaller } from "./get-user";

type Access = "OK" | "NOT_PARTICIPANT" | "NOT_LINKED" | "PASSWORD_CHANGE";

/**
 * Lets in participants whom the organisers gave an account, once they have a password of their own. Admins and
 * staff have their own side, and there is no way to act as a participant. The database applies the same rule.
 */
export async function requireParticipant(request: Request): Promise<AnyCaller> {
  const caller = await getUser(request);
  if (!caller) throw new Problem("UNAUTHENTICATED", "Your session has ended. Sign in again.");
  if (caller.user.role !== "PARTICIPANT") throw new Problem("FORBIDDEN", "This account is for organisers. Use the organiser sign-in.");
  const access = await call<Access>(caller.db, "portal_access");
  if (access === "PASSWORD_CHANGE") throw new Problem("PASSWORD_CHANGE_REQUIRED", "Choose a password of your own first.");
  if (access !== "OK") throw new Problem("FORBIDDEN", "This account isn't linked to a registration. Ask the organisers.");
  return caller;
}
