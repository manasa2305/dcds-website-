import "server-only";
import { Problem } from "@/lib/utils/errors";
import type { Caller } from "./get-user";
import { requireAuth } from "./require-auth";

export async function requireAdmin(request: Request): Promise<Caller> {
  const caller = await requireAuth(request);
  if (caller.user.role !== "ADMIN") throw new Problem("FORBIDDEN", "Only an admin can do this.");
  return caller;
}
