import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Problem } from "@/lib/utils/errors";
import type { OpsEvent } from "@/types";
import { call, read, readAll } from "./database";

type EventRow = {
  id: string; name: string; description: string; event_date: string; start_time: string; end_time: string; venue: string; capacity: number; end_date: string | null; evening_from: string;
  status: "DRAFT" | "UPCOMING" | "ACTIVE" | "COMPLETED" | "CANCELLED"; auto_status?: boolean; registered_count: number; present_count: number;
};

const toEvent = (row: EventRow): OpsEvent => ({
  id: row.id, name: row.name, description: row.description, date: row.event_date, endDate: row.end_date, eveningFrom: row.evening_from.slice(0, 5),
  startTime: row.start_time.slice(0, 5), endTime: row.end_time.slice(0, 5),
  venue: row.venue, capacity: row.capacity, status: row.status === "ACTIVE" ? "LIVE" : row.status, // Missing until the migration that adds it has been run.
  autoStatus: row.auto_status ?? false,
  registeredCount: row.registered_count, presentCount: row.present_count,
});

export async function listEvents(db: SupabaseClient): Promise<OpsEvent[]> {
  const rows = await readAll<EventRow>((from, to) => db.from("event_details").select("*", { count: "exact" }).order("event_date").order("id").range(from, to));
  return rows.map(toEvent);
}

export async function getEvent(db: SupabaseClient, eventId: string): Promise<OpsEvent> {
  const { rows } = await read<EventRow | null>(db.from("event_details").select("*").eq("id", eventId).maybeSingle());
  if (!rows) throw new Problem("NOT_FOUND", "This event doesn't exist.");
  return toEvent(rows);
}

export async function createEvent(db: SupabaseClient, input: Record<string, unknown>): Promise<OpsEvent> {
  return getEvent(db, await call<string>(db, "create_event", { p_input: input }));
}

export async function updateEvent(db: SupabaseClient, eventId: string, input: Record<string, unknown>): Promise<OpsEvent> {
  await call(db, "update_event", { p_event_id: eventId, p_input: input });
  return getEvent(db, eventId);
}
