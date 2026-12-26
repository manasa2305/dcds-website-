import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import { camel } from "@/lib/utils/case";
import { Problem } from "@/lib/utils/errors";
import * as p from "@/types/portal";
import { call, read, readAll } from "./database";

/**
 * What participants read. Everything goes through their own database client, so row level
 * security leaves out other people's records and whatever isn't published to them.
 */

/** Turns rows into the agreed shape, which also drops any column that isn't part of it. */
export const shape = <S extends z.ZodType>(schema: S, rows: unknown[]): z.output<S>[] => rows.map((row) => schema.parse(camel(row)));

const eventOf = (row: unknown) => {
  const event = camel(row);
  return p.portalEventSchema.parse({ ...event, startTime: String(event.startTime).slice(0, 5), endTime: String(event.endTime).slice(0, 5) });
};

export const getProfile = (db: SupabaseClient) => call<p.Profile>(db, "portal_me");

export async function listPortalEvents(db: SupabaseClient): Promise<p.PortalEvent[]> {
  return (await readAll<unknown>((from, to) => db.from("portal_events").select("*", { count: "exact" }).order("event_date").order("id").range(from, to))).map(eventOf);
}

export async function getPortalEvent(db: SupabaseClient, eventId: string): Promise<p.PortalEvent> {
  const { rows } = await read<unknown>(db.from("portal_events").select("*").eq("id", eventId).maybeSingle());
  if (!rows) throw new Problem("NOT_FOUND", "This event isn't available.");
  return eventOf(rows);
}

/** Null when they aren't registered. */
export async function getRegistration(db: SupabaseClient, eventId: string): Promise<p.Registration | null> {
  const { rows } = await read<unknown>(db.from("my_registrations").select("*").eq("event_id", eventId).maybeSingle());
  return rows ? p.registrationSchema.parse(camel(rows)) : null;
}

export async function requireRegistration(db: SupabaseClient, eventId: string): Promise<p.Registration> {
  const registration = await getRegistration(db, eventId);
  if (!registration) throw new Problem("NOT_FOUND", "You aren't registered for this event.");
  return registration;
}

type Dates = { status: (typeof p.milestoneStates)[number]; startAt: string; endAt: string | null };
/** An organiser's word counts first. Otherwise it follows the dates: a moment without an end is done once it has come. */
export function stateOf({ status, startAt, endAt }: Dates, now = Date.now()): p.Milestone["state"] {
  if (status !== "AUTO") return status;
  if (now < Date.parse(startAt)) return "UPCOMING";
  return endAt && now < Date.parse(endAt) ? "CURRENT" : "COMPLETED";
}

const milestoneRow = p.contentSchemas.milestones;
const withState = (row: z.output<typeof milestoneRow>) => p.milestoneSchema.parse({ ...row, state: stateOf(row) });

export async function getMilestones(db: SupabaseClient, eventId: string) {
  const { rows } = await read<unknown[]>(db.from("event_milestones").select("*").eq("event_id", eventId).order("start_at").order("display_order"));
  const milestones = shape(milestoneRow, rows).map(withState);
  return { milestones, completed: milestones.filter((m) => m.state === "COMPLETED").length, total: milestones.length };
}

export async function getSchedule(db: SupabaseClient, eventId: string) {
  const { rows } = await read<unknown[]>(db.from("event_schedule").select("*").eq("event_id", eventId).order("start_at").order("display_order"));
  return shape(p.scheduleEntrySchema, rows);
}
export async function getResources(db: SupabaseClient, eventId: string) {
  const { rows } = await read<unknown[]>(db.from("event_resources").select("*").eq("event_id", eventId).order("display_order"));
  return shape(p.resourceSchema, rows);
}
export async function getRules(db: SupabaseClient, eventId: string) {
  const { rows } = await read<unknown[]>(db.from("event_rules").select("*").eq("event_id", eventId).order("display_order"));
  return shape(p.ruleSchema, rows);
}

export async function listAnnouncements(db: SupabaseClient, limit = 200) {
  const { rows } = await read<unknown[]>(db.from("announcement_details").select("*").order("published_at", { ascending: false }).limit(limit));
  return shape(p.announcementSchema, rows);
}
export async function getAnnouncement(db: SupabaseClient, id: string) {
  const { rows } = await read<unknown>(db.from("announcement_details").select("*").eq("id", id).maybeSingle());
  if (!rows) throw new Problem("NOT_FOUND", "This announcement isn't available.");
  return p.announcementSchema.parse(camel(rows));
}

export async function listNotifications(db: SupabaseClient) {
  // Scheduled announcements have no timer of their own. They are sent when the first person looks.
  await call(db, "deliver_announcements");
  const [{ rows }, unread] = await Promise.all([
    read<unknown[]>(db.from("notification_details").select("*").order("created_at", { ascending: false }).order("id").limit(100)),
    read(db.from("notifications").select("id", { count: "exact", head: true }).eq("is_read", false)),
  ]);
  return { notifications: shape(p.notificationSchema, rows), unread: unread.count };
}

export async function listMyEvents(db: SupabaseClient): Promise<p.MyEvent[]> {
  const { rows } = await read<unknown[]>(db.from("my_registrations").select("*").order("created_at", { ascending: false }));
  const registrations = shape(p.registrationSchema, rows);
  if (!registrations.length) return [];
  const ids = registrations.map((r) => r.eventId);
  const [events, receipts, milestones] = await Promise.all([
    read<unknown[]>(db.from("portal_events").select("*").in("id", ids)),
    read<{ registration_id: string }[]>(db.from("payment_submissions").select("*").in("registration_id", registrations.map((r) => r.id)).order("uploaded_at", { ascending: false })),
    read<{ event_id: string }[]>(db.from("event_milestones").select("*").in("event_id", ids)),
  ]);
  const byId = new Map(events.rows.map(eventOf).map((event) => [event.id, event]));
  return registrations.flatMap((registration) => {
    // An organiser may have registered them for an event that was never set up in the portal.
    const event = byId.get(registration.eventId);
    if (!event) return [];
    const receipt = receipts.rows.find((row) => row.registration_id === registration.id);
    const steps = shape(milestoneRow, milestones.rows.filter((row) => row.event_id === event.id));
    return [{ event, registration, receipt: receipt ? p.submissionSchema.parse(camel(receipt)) : null, progress: { completed: steps.filter((step) => stateOf(step) === "COMPLETED").length, total: steps.length } }];
  });
}

export async function getDashboard(db: SupabaseClient): Promise<p.PortalDashboard> {
  const events = await listMyEvents(db);
  const active = events.filter(({ event, registration }) => registration.registrationStatus !== "CANCELLED" && !["COMPLETED", "CANCELLED"].includes(event.currentStatus));
  const ids = active.map(({ event }) => event.id);
  const now = new Date().toISOString();
  const soon = (table: string) => (ids.length ? read<unknown[]>(db.from(table).select("*").in("event_id", ids).gt("start_at", now).order("start_at").limit(10)) : { rows: [] });
  const [announcements, milestones, sessions] = await Promise.all([listAnnouncements(db, 4), soon("event_milestones"), soon("event_schedule")]);

  const names = new Map(active.map(({ event }) => [event.id, event.name]));
  const item = (kind: "MILESTONE" | "SESSION") => (row: unknown) => {
    const { id, eventId, title, startAt } = camel(row) as { id: string; eventId: string; title: string; startAt: string };
    return { id, eventId, eventName: names.get(eventId) ?? "", title, at: startAt, kind };
  };
  const deadlines = active.flatMap(({ event, registration }) =>
    event.paymentDeadline && event.paymentDeadline > now && registration.registrationStatus === "PENDING" && registration.paymentStatus !== "APPROVED"
      ? [{ id: `${event.id}-payment`, eventId: event.id, eventName: event.name, title: "Payment deadline", at: event.paymentDeadline, kind: "DEADLINE" as const }] : []);
  const upcoming = [...deadlines, ...milestones.rows.map(item("MILESTONE")), ...sessions.rows.map(item("SESSION"))].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(0, 8);
  return { events, announcements, upcoming };
}
