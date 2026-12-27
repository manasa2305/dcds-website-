import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Pagination } from "@/lib/utils/api-response";
import { Problem } from "@/lib/utils/errors";
import { participantCreate, type ParticipantQuery } from "@/lib/validations/participants";
import type { AttendanceMethod, CheckIn, Participant } from "@/types";
import type { registrationDataSchema } from "@/types/portal";
import type { z } from "zod";
import { call, read, readAll, readPage } from "./database";

/** A row of the registration_details view. */
export type RegistrationRow = {
  id: string; event_id: string; code: string; registration_number: string; registration_status: "PENDING" | "CONFIRMED" | "CANCELLED";
  full_name: string; email: string | null; phone: string | null; college: string | null; department: string | null; year: string | null;
  attendance_id: string | null; checked_in_at: string | null; method: AttendanceMethod | null; checked_in_by_name: string | null;
  check_ins: CheckIn[];
  registration_data?: RegistrationData;
};
type RegistrationData = z.infer<typeof registrationDataSchema>;

/** The portal's extra answers as plain lines. */
const detailsOf = (data: RegistrationData | undefined) => [
  ...(data?.studentNumber ? [{ label: "Student number", value: data.studentNumber }] : []),
  ...(data?.teamName ? [{ label: "Team", value: data.teamName }] : []),
  ...(data?.teamMembers?.length ? [{ label: "Team members", value: data.teamMembers.map((m) => (m.email ? `${m.name} (${m.email})` : m.name)).join(", ") }] : []),
  ...(data?.answers ?? []).map(({ label, value }) => ({ label, value })),
];

/** What the screens use, plus three fields they don't show yet. */
export type RegisteredParticipant = Participant & { department: string; year: string; registrationStatus: RegistrationRow["registration_status"] };

/** The `id` the screens use for a participant is the registration, which belongs to one event. */
export const toParticipant = (row: RegistrationRow): RegisteredParticipant => ({
  id: row.id, eventId: row.event_id, code: row.code, name: row.full_name, registrationNumber: row.registration_number,
  email: row.email ?? "", phone: row.phone ?? "", college: row.college ?? "", department: row.department ?? "", year: row.year ?? "",
  registrationStatus: row.registration_status,
  details: detailsOf(row.registration_data),
  attendance: row.checked_in_at && row.method ? { checkedInAt: row.checked_in_at, method: row.method, checkedInBy: row.checked_in_by_name ?? "Unknown" } : null,
  checkIns: row.check_ins,
});

export async function listParticipants(db: SupabaseClient, eventId: string, filter: ParticipantQuery): Promise<{ data: RegisteredParticipant[]; pagination?: Pagination }> {
  const query = (from: number, to: number) => {
    let q = db.from("registration_details").select("*", { count: "exact" }).eq("event_id", eventId);
    if (filter.registrationStatus !== "ALL") q = q.eq("registration_status", filter.registrationStatus);
    if (filter.attendance === "PRESENT") q = q.not("attendance_id", "is", null);
    if (filter.attendance === "ABSENT") q = q.is("attendance_id", null);
    // Every word must appear somewhere, as in the search on the page. "%", "_" and "\" are ordinary characters here.
    for (const word of filter.search?.toLowerCase().split(/\s+/).filter(Boolean) ?? []) q = q.like("search_text", `%${word.replace(/[\\%_]/g, "\\$&")}%`);
    return q.order("created_at").order("id").range(from, to);
  };
  if (!filter.page && !filter.pageSize) return { data: (await readAll<RegistrationRow>(query)).map(toParticipant) };

  const { rows, pagination } = await readPage<RegistrationRow>(query, filter.page ?? 1, filter.pageSize ?? 50);
  return { data: rows.map(toParticipant), pagination };
}

export async function getParticipant(db: SupabaseClient, eventId: string, registrationId: string): Promise<RegisteredParticipant> {
  const { rows } = await read<RegistrationRow | null>(db.from("registration_details").select("*").eq("event_id", eventId).eq("id", registrationId).maybeSingle());
  if (!rows) throw new Problem("NOT_FOUND", "This participant is no longer in the event.");
  return toParticipant(rows);
}

export async function createParticipant(db: SupabaseClient, eventId: string, input: Record<string, unknown>) {
  return getParticipant(db, eventId, await call<string>(db, "register_participant", { p_event_id: eventId, p_input: input }));
}

export async function updateParticipant(db: SupabaseClient, eventId: string, registrationId: string, input: Record<string, unknown>) {
  await call(db, "update_registration", { p_event_id: eventId, p_registration_id: registrationId, p_input: input });
  return getParticipant(db, eventId, registrationId);
}

export const deleteParticipant = (db: SupabaseClient, eventId: string, registrationId: string) =>
  call<void>(db, "remove_registration", { p_event_id: eventId, p_registration_id: registrationId });

type Skipped = { row: number; code: string; registrationNumber: string; reason: string };

/** `row` counts from 1 in the list that was sent. Everything that can be added is; the rest is explained. */
export async function importParticipants(db: SupabaseClient, eventId: string, list: unknown[]) {
  const rows: unknown[] = [];
  const invalid: Skipped[] = [];
  list.forEach((raw, i) => {
    const result = participantCreate.safeParse(raw);
    if (result.success) rows.push({ ...result.data, row: i + 1 });
    else {
      const given = (raw as { registrationNumber?: unknown } | null)?.registrationNumber;
      invalid.push({
        row: i + 1, code: "VALIDATION_ERROR", registrationNumber: typeof given === "string" || typeof given === "number" ? String(given) : "",
        reason: result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join(" "),
      });
    }
  });
  // Sent even when no row is left, so that permission is still checked and the attempt recorded.
  const done = await call<{ imported: number; skipped: Skipped[] }>(db, "import_participants", { p_event_id: eventId, p_rows: rows });
  const skipped = [...invalid, ...done.skipped].sort((a, b) => a.row - b.row);
  return { total: list.length, imported: done.imported, failed: skipped.length, skipped };
}
