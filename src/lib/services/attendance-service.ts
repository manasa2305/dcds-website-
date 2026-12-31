import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { percent } from "@/lib/utils/format";
import type { AttendanceMethod, AttendanceRecord, CheckInResult, Session } from "@/types";
import { call, readAll } from "./database";
import { getEvent } from "./event-service";
import { toParticipant, type RegistrationRow } from "./participant-service";

/** A row of the attendance_details view: one check-in. */
export type AttendanceRow = Session & { id: string; attendance_id: string; code: string; full_name: string; checked_in_at: string; method: AttendanceMethod; checked_in_by_name: string | null };

export const toRecord = (row: AttendanceRow): AttendanceRecord => ({
  id: row.attendance_id, participantId: row.id, participantName: row.full_name, participantCode: row.code, day: row.day, slot: row.slot,
  checkedInAt: row.checked_in_at, method: row.method, checkedInBy: row.checked_in_by_name ?? "Unknown",
});

export async function listAttendance(db: SupabaseClient, eventId: string): Promise<AttendanceRecord[]> {
  const rows = await readAll<AttendanceRow>((from, to) =>
    db.from("attendance_details").select("*", { count: "exact" }).eq("event_id", eventId).order("checked_in_at", { ascending: false }).order("attendance_id").range(from, to),
  );
  return rows.map(toRecord);
}

export async function attendanceSummary(db: SupabaseClient, eventId: string) {
  const { registeredCount: registered, presentCount: present } = await getEvent(db, eventId);
  return { registered, present, pending: registered - present, attendancePercentage: percent(present, registered) };
}

/** Why a pass doesn't count. */
export const refusals = { WRONG_EVENT: "This pass is for another event.", EXPIRED_CODE: "This code has expired.", UNKNOWN_CODE: "This isn't a valid pass." };

type Answer = { outcome: "CHECKED_IN" | "ALREADY_CHECKED_IN"; session: Session; registration: RegistrationRow } | Extract<CheckInResult, { outcome: "INVALID" }>;

function explain(answer: Answer): { result: CheckInResult; message: string } {
  if (answer.outcome === "INVALID")
    return { result: answer, message: refusals[answer.reason] };
  const participant = toParticipant(answer.registration);
  return { result: { outcome: answer.outcome, session: answer.session, participant }, message: answer.outcome === "CHECKED_IN" ? `${participant.name} is checked in.` : `${participant.name} was already checked in.` };
}

const at = (session?: Session) => (session ? { p_day: session.day, p_slot: session.slot } : {});

/** Without a session, the one it is time for. */
export const checkIn = async (db: SupabaseClient, eventId: string, { registrationId, session }: { registrationId: string; session?: Session }) =>
  explain(await call<Answer>(db, "check_in", { p_event_id: eventId, p_registration_id: registrationId, ...at(session) }));

export const checkInByQr = async (db: SupabaseClient, eventId: string, { token, session }: { token: string; session?: Session }) =>
  explain(await call<Answer>(db, "check_in_by_qr", { p_event_id: eventId, p_token: token, ...at(session) }));
