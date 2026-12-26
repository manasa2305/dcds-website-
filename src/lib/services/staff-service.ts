import "server-only";
import type { AuthError, SupabaseClient } from "@supabase/supabase-js";
import { accounts } from "@/lib/supabase/admin";
import { Problem } from "@/lib/utils/errors";
import type { StaffBody } from "@/lib/validations/staff";
import type { StaffMember } from "@/types";
import { call, read, readAll } from "./database";

type StaffRow = { id: string; full_name: string; email: string; role: StaffMember["role"]; event_staff: { event_id: string; can_announce: boolean }[] };
const columns = "id, full_name, email, role, event_staff!event_staff_staff_user_id_fkey(event_id, can_announce)";
const toMember = (row: StaffRow): StaffMember => ({
  id: row.id, name: row.full_name, email: row.email, role: row.role, assignedEventIds: row.event_staff.map((item) => item.event_id),
  announcementEventIds: row.event_staff.filter((item) => item.can_announce).map((item) => item.event_id),
});

function accountProblem(error: AuthError, email: string): Error {
  if (error.code === "email_exists" || error.code === "user_already_exists") return new Problem("DUPLICATE", `${email} already has an account.`);
  if (error.code === "weak_password") return new Problem("VALIDATION_ERROR", "This password is too weak. Choose a longer one.");
  if (error.code === "user_not_found") return new Problem("NOT_FOUND", "This person no longer has an account.");
  return error;
}

export async function listStaff(db: SupabaseClient): Promise<StaffMember[]> {
  const rows = await readAll<StaffRow>((from, to) => db.from("profiles").select(columns, { count: "exact" }).neq("role", "PARTICIPANT").order("full_name").order("id").range(from, to));
  return rows.map(toMember);
}

async function getStaff(db: SupabaseClient, id: string): Promise<StaffMember> {
  const { rows } = await read<StaffRow | null>(db.from("profiles").select(columns).eq("id", id).neq("role", "PARTICIPANT").maybeSingle());
  if (!rows) throw new Problem("NOT_FOUND", "This person no longer has an account.");
  return toMember(rows);
}

/** Runs as the admin, so the database checks their role again and records who made the change. */
async function setStaff(db: SupabaseClient, id: string, { name, role, assignedEventIds, announcementEventIds }: StaffBody) {
  await call<void>(db, "set_staff", { p_user_id: id, p_name: name, p_role: role, p_event_ids: assignedEventIds });
  if (announcementEventIds) await call<void>(db, "set_announcer", { p_user_id: id, p_event_ids: announcementEventIds });
}

export async function createStaff(db: SupabaseClient, input: StaffBody): Promise<StaffMember> {
  const auth = accounts();
  const { data, error } = await auth.createUser({ email: input.email, password: input.password, email_confirm: true, user_metadata: { full_name: input.name } });
  if (error) throw accountProblem(error, input.email);
  try {
    await setStaff(db, data.user.id, input);
  } catch (problem) {
    // Don't leave half an account behind.
    await auth.deleteUser(data.user.id);
    throw problem;
  }
  return getStaff(db, data.user.id);
}

export async function updateStaff(db: SupabaseClient, id: string, input: StaffBody): Promise<StaffMember> {
  const before = await getStaff(db, id);
  const changes = { ...(input.email !== before.email && { email: input.email, email_confirm: true }), ...(input.password && { password: input.password }) };
  const auth = Object.keys(changes).length ? accounts() : undefined;
  await setStaff(db, id, input);
  if (auth) {
    const { error } = await auth.updateUserById(id, changes);
    if (error) throw accountProblem(error, input.email);
  }
  return getStaff(db, id);
}
