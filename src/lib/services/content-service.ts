import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SessionUser } from "@/types";
import { camel, snake } from "@/lib/utils/case";
import { Problem } from "@/lib/utils/errors";
import * as p from "@/types/portal";
import { call, read, readAll } from "./database";
import { shape } from "./portal-service";

/** What organisers publish in the portal: its settings, timeline, schedule, rules, resources and announcements. */

export function kindOf(value: string): p.ContentKind {
  const kind = p.contentKinds.find((name) => name === value);
  if (!kind) throw new Problem("NOT_FOUND", "There is nothing of this kind.");
  return kind;
}

/** Before it is first saved, an event has the defaults: not published, free, for single people. */
const untouched: p.PortalSettings = {
  isPublished: false, portalStatus: "UPCOMING", endDate: null, bannerUrl: null, objectives: null, eligibility: null, eventFormat: null, organisingTeam: null, links: [],
  registrationOpensAt: null, registrationClosesAt: null, registrationFee: 0, paymentMethod: null, paymentUpiId: null, paymentInstructions: null, paymentDeadline: null,
  requireStudentNumber: false, teamMin: 1, teamMax: 1, registrationFields: [],
};
export async function getSettings(db: SupabaseClient, eventId: string): Promise<p.PortalSettings> {
  const { rows } = await read<unknown>(db.from("event_portal_settings").select("*").eq("event_id", eventId).maybeSingle());
  return rows ? p.portalSettingsSchema.parse(camel(rows)) : untouched;
}
export async function saveSettings(db: SupabaseClient, eventId: string, input: object) {
  await call(db, "save_portal_settings", { p_event_id: eventId, p_input: snake(input) });
  return getSettings(db, eventId);
}

export async function listContent<K extends p.ContentKind>(db: SupabaseClient, eventId: string, kind: K): Promise<p.ContentItem<K>[]> {
  const query = db.from(`event_${kind}`).select("*").eq("event_id", eventId);
  const dated = kind === "milestones" || kind === "schedule";
  const { rows } = await read<unknown[]>((dated ? query.order("start_at") : query).order("display_order"));
  return shape(p.contentSchemas[kind], rows) as p.ContentItem<K>[];
}
export async function saveContent(db: SupabaseClient, eventId: string, kind: p.ContentKind, id: string | null, input: object) {
  const saved = await call<string>(db, "save_event_content", { p_event_id: eventId, p_kind: kind, p_id: id, p_input: snake(input) });
  const { rows } = await read<unknown>(db.from(`event_${kind}`).select("*").eq("id", saved).single());
  return p.contentSchemas[kind].parse(camel(rows));
}
export const deleteContent = (db: SupabaseClient, eventId: string, kind: p.ContentKind, id: string) => call<void>(db, "delete_event_content", { p_event_id: eventId, p_kind: kind, p_id: id });
export async function reorderContent(db: SupabaseClient, eventId: string, kind: p.ContentKind, ids: string[]) {
  await call(db, "reorder_event_content", { p_event_id: eventId, p_kind: kind, p_ids: ids });
  return listContent(db, eventId, kind);
}

export async function listOpsAnnouncements(db: SupabaseClient, user: SessionUser) {
  const [rows, events] = await Promise.all([
    readAll<unknown>((from, to) => db.from("announcement_details").select("*", { count: "exact" }).order("created_at", { ascending: false }).order("id").range(from, to)),
    readAll<{ id: string; name: string; event_staff: { staff_user_id: string; can_announce: boolean }[] }>((from, to) =>
      db.from("events").select("id, name, event_staff(staff_user_id, can_announce)", { count: "exact" }).order("event_date").order("id").range(from, to)),
  ]);
  const writable = events.filter((event) => user.role === "ADMIN" || event.event_staff.some((row) => row.staff_user_id === user.id && row.can_announce)).map(({ id, name }) => ({ id, name }));
  return { announcements: shape(p.opsAnnouncementSchema, rows), writable };
}
export async function getOpsAnnouncement(db: SupabaseClient, id: string): Promise<p.OpsAnnouncement> {
  const { rows } = await read<unknown>(db.from("announcement_details").select("*").eq("id", id).maybeSingle());
  if (!rows) throw new Problem("NOT_FOUND", "This announcement doesn't exist.");
  return p.opsAnnouncementSchema.parse(camel(rows));
}
export async function saveAnnouncement(db: SupabaseClient, id: string | null, input: object) {
  return getOpsAnnouncement(db, await call<string>(db, "save_announcement", { p_id: id, p_input: snake(input) }));
}
export async function publishAnnouncement(db: SupabaseClient, id: string, at?: string | null) {
  await call(db, "publish_announcement", { p_id: id, p_at: at ?? null });
  return getOpsAnnouncement(db, id);
}
export async function archiveAnnouncement(db: SupabaseClient, id: string) {
  await call(db, "archive_announcement", { p_id: id });
  return getOpsAnnouncement(db, id);
}
