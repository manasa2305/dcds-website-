import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { formatTime, percent } from "@/lib/utils/format";
import type { AttendanceRecord, CheckInResult } from "@/types";
import { call, readAll } from "./database";
import { getEvent } from "./event-service";
import { toParticipant, type RegistrationRow } from "./participant-service";

export const toRecord = (row: RegistrationRow): AttendanceRecord => ({
  id: row.attendance_id as string, participantId: row.id, participantName: row.full_name, participantCode: row.code,
  checkedInAt: row.checked_in_at as string, method: row.method as AttendanceRecord["method"], checkedInBy: row.checked_in_by_name ?? "Unknown",
});

export async function listAttendance(db: SupabaseClient, eventId: string): Promise<AttendanceRecord[]> {
  const rows = await readAll<RegistrationRow>((from, to) =>
    db.from("registration_details").select("*", { count: "exact" }).eq("event_id", eventId).not("attendance_id", "is", null)
      .order("checked_in_at", { ascending: false }).order("id").range(from, to),
  );
  return rows.map(toRecord);
}

export async function attendanceSummary(db: SupabaseClient, eventId: string) {
  const { registeredCount: registered, presentCount: present } = await getEvent(db, eventId);
  return { registered, present, pending: registered - present, attendancePercentage: percent(present, registered) };
}

type Answer = { outcome: "CHECKED_IN" | "ALREADY_CHECKED_IN"; registration: RegistrationRow } | Extract<CheckInResult, { outcome: "INVALID" }>;

const invalidMessages: Record<Extract<CheckInResult, { outcome: "INVALID" }>["reason"], string> = {
  UNKNOWN_CODE: "This isn't a valid pass.",
  WRONG_EVENT: "This pass is for another event.",
  TOKEN_EXPIRED: "This QR pass has expired. Ask the attendee to refresh their live pass.",
  TOKEN_REVOKED: "This QR pass has been replaced or revoked. Ask the attendee to show the latest code.",
  TOKEN_USED: "This one-time QR pass has already been used.",
};

function explain(answer: Answer): { result: CheckInResult; message: string } {
  if (answer.outcome === "INVALID") {
    return { result: answer, message: invalidMessages[answer.reason] };
  }
  const participant = toParticipant(answer.registration);
  if (answer.outcome === "CHECKED_IN") {
    return { result: { outcome: answer.outcome, participant }, message: `${participant.name} is checked in.` };
  }
  const time = participant.attendance ? formatTime(participant.attendance.checkedInAt) : "";
  return {
    result: { outcome: answer.outcome, participant },
    message: time ? `Already checked in at ${time}.` : `${participant.name} was already checked in.`,
  };
}

export const checkIn = async (db: SupabaseClient, eventId: string, registrationId: string) =>
  explain(await call<Answer>(db, "check_in", { p_event_id: eventId, p_registration_id: registrationId }));

export const checkInByQr = async (db: SupabaseClient, eventId: string, token: string) =>
  explain(await call<Answer>(db, "check_in_by_qr", { p_event_id: eventId, p_token: token }));
