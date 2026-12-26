import "server-only";
import { Problem } from "@/lib/utils/errors";
import { getUser, type Caller } from "./get-user";

export async function requireAuth(request: Request): Promise<Caller> {
  const caller = await getUser(request);
  if (!caller) throw new Problem("UNAUTHENTICATED", "Your session has ended. Sign in again.");
  return caller;
}
