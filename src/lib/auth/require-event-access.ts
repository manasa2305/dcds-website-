import "server-only";
import { getEvent } from "@/lib/services/event-service";
import { Problem } from "@/lib/utils/errors";
import { idOf } from "@/lib/utils/api-response";
import type { Caller } from "./get-user";
import { requireAuth } from "./require-auth";

/**
 * Lets in admins, and staff assigned to the event. Other staff get the same answer whether
 * or not the event exists. Returns the checked ID.
 */
export async function checkEventAccess({ user, db }: Caller, id: string, { adminOnly = false } = {}): Promise<string> {
  if (user.role !== "ADMIN") {
    if (adminOnly) throw new Problem("FORBIDDEN", "Only an admin can do this.");
    if (!user.assignedEventIds.includes(id.toLowerCase())) throw new Problem("FORBIDDEN", "You aren't assigned to this event.");
    return id.toLowerCase();
  }
  const eventId = idOf(id, "event");
  await getEvent(db, eventId);
  return eventId;
}

export async function requireEventAccess(request: Request, id: string, options?: { adminOnly?: boolean }): Promise<Caller & { eventId: string }> {
  const caller = await requireAuth(request);
  return { ...caller, eventId: await checkEventAccess(caller, id, options) };
}
