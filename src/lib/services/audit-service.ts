import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Activity } from "@/types";
import { readPage } from "./database";

/** A row of the audit_details view. */
export type AuditRow = {
  id: string; event_id: string | null; event_name: string | null; user_name: string | null; action: string; entity_type: string; entity_id: string | null;
  metadata: Record<string, unknown>; created_at: string;
};

const sentences: Record<string, (m: Record<string, unknown>) => string> = {
  EVENT_CREATED: () => "Event created",
  EVENT_UPDATED: () => "Event details changed",
  PARTICIPANT_ADDED: (m) => `${m.name} added`,
  PARTICIPANT_UPDATED: (m) => `${m.name}'s details changed`,
  PARTICIPANT_REMOVED: (m) => `${m.name} removed`,
  PARTICIPANTS_IMPORTED: (m) => `${m.imported} participants imported`,
  CHECKED_IN: (m) => `Participant checked in${m.day ? `, day ${m.day} ${String(m.slot).toLowerCase()}` : ""} (${m.method === "QR" ? "QR" : "manual"})`,
  GOODIE_CREATED: (m) => `${m.name} added to the inventory`,
  GOODIE_UPDATED: (m) => `${m.name} settings changed`,
  STOCK_CHANGED: (m) => (Number(m.quantity) > 0 ? `${m.quantity} added to ${m.name}` : `${-Number(m.quantity)} taken off ${m.name}`),
  GOODIE_ISSUED: (m) => `${m.quantity} of ${m.name} issued to ${m.code}`,
  STAFF_ASSIGNED: (m) => `${m.name} assigned`,
  STAFF_REMOVED: (m) => `${m.name} unassigned`,
  ROLE_CHANGED: (m) => `${m.name} is now ${m.to === "ADMIN" ? "an admin" : "an organiser"}`,
  ANNOUNCER_CHANGED: (m) => (m.allowed ? "An organiser may now write announcements" : "An organiser may no longer write announcements"),
  ACCOUNT_LINKED: (m) => `${m.name}'s account linked to their registrations`,
  INVITATIONS_REQUESTED: (m) => `Invitations requested for ${m.count} ${m.count === 1 ? "participant" : "participants"}`,
  PORTAL_REGISTERED: (m) => `${m.name} registered in the portal as ${m.code}`,
  PORTAL_SETTINGS_CHANGED: () => "Portal settings changed",
  PAYMENT_SUBMITTED: (m) => `${m.code} sent a payment receipt`,
  PAYMENT_APPROVED: (m) => `Payment of ${m.code} approved`,
  PAYMENT_REJECTED: (m) => `Payment of ${m.code} rejected`,
  CONTENT_SAVED: (m) => `${m.title} saved in the ${m.kind}`,
  CONTENT_REMOVED: (m) => `${m.title} removed from the ${m.kind}`,
  CONTENT_REORDERED: (m) => `Order of the ${m.kind} changed`,
  SUPPORT_CATEGORY_SAVED: (m) => `Support category saved: ${m.name}`,
  SUPPORT_AGENT_CHANGED: (m) => `${m.name} now handles ${m.categories} support ${m.categories === 1 ? "category" : "categories"}`,
  SUPPORT_SETTINGS_CHANGED: () => "Support rules changed",
  ANNOUNCEMENT_CREATED: (m) => `Announcement drafted: ${m.title}`,
  ANNOUNCEMENT_EDITED: (m) => `Announcement edited: ${m.title}`,
  ANNOUNCEMENT_PUBLISHED: (m) => `Announcement published: ${m.title}`,
  ANNOUNCEMENT_SCHEDULED: (m) => `Announcement scheduled: ${m.title}`,
  ANNOUNCEMENT_ARCHIVED: (m) => `Announcement archived: ${m.title}`,
};

export const toActivity = (row: AuditRow): Activity => ({
  id: row.id, at: row.created_at, by: row.user_name ?? "Unknown", text: sentences[row.action]?.(row.metadata) ?? row.action,
});

export async function listAuditLogs(db: SupabaseClient, { eventId, page, pageSize }: { eventId?: string; page: number; pageSize: number }) {
  const { rows, pagination } = await readPage<AuditRow>((from, to) => {
    const query = db.from("audit_details").select("*", { count: "exact" });
    return (eventId ? query.eq("event_id", eventId) : query).order("created_at", { ascending: false }).order("id").range(from, to);
  }, page, pageSize);
  return {
    data: rows.map((row) => ({
      ...toActivity(row), eventId: row.event_id, eventName: row.event_name, action: row.action, entityType: row.entity_type, entityId: row.entity_id, metadata: row.metadata,
    })),
    pagination,
  };
}
