import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { SessionUser } from "@/types";
import { posterStore } from "@/lib/supabase/admin";
import { camel, snake } from "@/lib/utils/case";
import { Problem } from "@/lib/utils/errors";
import { fileType } from "@/lib/utils/file-type";
import { POSTER_MAX } from "@/lib/validations/portal";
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
  isPublished: false, portalStatus: "AUTO", bannerUrl: null, objectives: null, eligibility: null, eventFormat: null, organisingTeam: null, links: [],
  registrationOpensAt: null, registrationClosesAt: null, registrationFee: 0, paymentMethod: null, paymentUpiId: null, paymentInstructions: null, paymentDeadline: null,
  requireStudentNumber: false, teamMin: 1, teamMax: 1, registrationFields: [],
};
export async function getSettings(db: SupabaseClient, eventId: string): Promise<p.PortalSettings> {
  const { rows } = await read<unknown>(db.from("event_portal_settings").select("*").eq("event_id", eventId).maybeSingle());
  return rows ? p.portalSettingsSchema.parse(camel(rows)) : untouched;
}
export async function saveSettings(db: SupabaseClient, eventId: string, input: object) {
  const before = "bannerUrl" in input ? (await getSettings(db, eventId)).bannerUrl : null;
  await call(db, "save_portal_settings", { p_event_id: eventId, p_input: snake(input) });
  const saved = await getSettings(db, eventId);
  // A poster that was replaced or removed has no more use. If this fails, only a file nobody refers to is left.
  if (before?.startsWith(posters) && before !== saved.bannerUrl) {
    try {
      const { error } = await posterStore().remove([before.slice(posters.length)]);
      if (error) console.error("Removing an old poster failed:", error);
    } catch (problem) {
      console.error("Removing an old poster failed:", problem);
    }
  }
  return saved;
}

/** Where next.config.ts shows the bucket of posters. */
const posters = "/posters/";
/** Checks the picture, stores it and puts it in the place of the one before. */
export async function uploadPoster(db: SupabaseClient, eventId: string, request: Request) {
  const tooLarge = new Problem("VALIDATION_ERROR", "The picture is larger than 4 MB.");
  // Refused by its stated size before it is read, with some room for what surrounds the file.
  if (Number(request.headers.get("content-length") ?? 0) > POSTER_MAX + 20_000) throw tooLarge;
  const form = await request.formData().catch(() => {
    throw new Problem("BAD_REQUEST", "Send the poster as a form with a file.");
  });
  const file = form.get("poster");
  if (!(file instanceof File) || !file.size) throw new Problem("VALIDATION_ERROR", "Choose a picture first.");
  if (file.size > POSTER_MAX) throw tooLarge;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = fileType(bytes);
  if (!kind || kind.type === "application/pdf") throw new Problem("VALIDATION_ERROR", "This isn't a JPG, PNG or WebP picture. Choose another one.");

  // A new name each time, so browsers may keep a poster for a year and still show the next one at once.
  const path = `${eventId}/${randomUUID()}.${kind.extension}`;
  const store = posterStore();
  const { error } = await store.upload(path, bytes, { contentType: kind.type, cacheControl: "31536000", upsert: false });
  if (error) {
    console.error("Storing a poster failed:", error);
    throw new Problem("SERVICE_UNAVAILABLE", "The poster couldn't be stored. Try again in a moment.");
  }
  try {
    return await saveSettings(db, eventId, { bannerUrl: posters + path });
  } catch (problem) {
    await store.remove([path]);
    throw problem;
  }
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
