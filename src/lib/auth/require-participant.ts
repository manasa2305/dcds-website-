import "server-only";
import { Problem } from "@/lib/utils/errors";
import { getUser, type AnyCaller } from "./get-user";

/** Lets in participants only. Admins and staff have their own side, and there is no way to act as a participant. */
export async function requireParticipant(request: Request): Promise<AnyCaller> {
  const caller = await getUser(request);
  if (!caller) throw new Problem("UNAUTHENTICATED", "Your session has ended. Sign in again.");
  if (caller.user.role !== "PARTICIPANT") throw new Problem("FORBIDDEN", "This is for participant accounts.");
  return caller;
}
