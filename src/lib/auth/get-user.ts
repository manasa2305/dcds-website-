import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { accessTokenFrom, clientFor } from "@/lib/supabase/server";
import { fromDatabase, Problem } from "@/lib/utils/errors";
import type { SessionUser } from "@/types";

export type AnyUser = Omit<SessionUser, "role"> & { role: SessionUser["role"] | "PARTICIPANT" };
/** The person making the request, and a database client that can do only what they may. */
export type AnyCaller = { user: AnyUser; db: SupabaseClient };
/** The same for an organiser. */
export type Caller = { user: SessionUser; db: SupabaseClient };

/** Undefined when nobody is signed in. The role and events come from the database, never from the request. */
export async function getUser(request: Request): Promise<AnyCaller | undefined> {
  const token = await accessTokenFrom(request);
  if (!token) return undefined;
  const db = clientFor(token);

  // Asks Supabase, so a signed-out or deleted account stops working at once.
  const { data, error } = await db.auth.getUser(token);
  if (error) {
    if (error.status && error.status >= 400 && error.status < 500 && error.status !== 429) return undefined;
    throw new Problem("SERVICE_UNAVAILABLE", "Couldn't check who you are. Try again in a moment.");
  }

  const profile = await db
    .from("profiles")
    .select("id, full_name, email, role, event_staff!event_staff_staff_user_id_fkey(event_id)")
    .eq("id", data.user.id)
    .maybeSingle<{ id: string; full_name: string; email: string; role: AnyUser["role"]; event_staff: { event_id: string }[] }>();
  if (profile.error) throw fromDatabase(profile.error);
  if (!profile.data) return undefined;
  const { id, full_name: name, email, role, event_staff } = profile.data;
  return { db, user: { id, name, email, role, assignedEventIds: event_staff.map((row) => row.event_id) } };
}
