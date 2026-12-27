import { z } from "zod";
import { accessToken } from "@/lib/supabase/client";
import * as p from "@/types/portal";
import { apiBaseUrl } from "./config";
import { ApiError } from "./errors";
import { problemIn, request } from "./http";
import { LIMIT, send, slowChange } from "./send";

/**
 * The participant portal and its management pages. There is no demo version of these: invented
 * registrations, payments or progress would be too easy to take for real ones.
 */
const portal = "/api/portal";
const event = (id: string, rest = "") => `${portal}/events/${encodeURIComponent(id)}${rest}`;
const ops = (id: string, rest: string) => `/api/ops/events/${encodeURIComponent(id)}/${rest}`;
const done = z.unknown();

export const portalApi = {
  publicEvents: () => request("GET", "/api/public/events", p.publicEventsSchema),
  publicEvent: (id: string) => request("GET", `/api/public/events/${encodeURIComponent(id)}`, p.publicEventPageSchema),
  me: () => request("GET", `${portal}/me`, p.profileSchema),
  updateMe: (input: object) => request("PATCH", `${portal}/me`, p.profileSchema, input),
  dashboard: () => request("GET", `${portal}/dashboard`, p.dashboardSchema),
  event: (id: string) => request("GET", event(id), p.portalEventSchema),
  pass: (id: string) => request("GET", event(id, "/pass"), p.passSchema),
  registration: (id: string) => request("GET", event(id, "/registration"), p.registrationSchema.nullable()),
  myEvents: () => request("GET", `${portal}/my-events`, z.array(p.myEventSchema)),
  payment: (id: string) => request("GET", event(id, "/payment"), p.paymentSchema),
  receipt: (paymentId: string) => request("GET", `${portal}/payments/${encodeURIComponent(paymentId)}/receipt`, z.object({ url: z.string() })),
  milestones: (id: string) => request("GET", event(id, "/milestones"), p.milestonesSchema),
  schedule: (id: string) => request("GET", event(id, "/schedule"), z.array(p.scheduleEntrySchema)),
  resources: (id: string) => request("GET", event(id, "/resources"), z.array(p.resourceSchema)),
  rules: (id: string) => request("GET", event(id, "/rules"), z.array(p.ruleSchema)),
  announcements: () => request("GET", `${portal}/announcements`, z.array(p.announcementSchema)),
  announcement: (id: string) => request("GET", `${portal}/announcements/${encodeURIComponent(id)}`, p.announcementSchema),
  readAnnouncement: (id: string) => request("POST", `${portal}/announcements/${encodeURIComponent(id)}/read`, p.announcementSchema, {}),
  notifications: () => request("GET", `${portal}/notifications`, p.notificationsSchema),
  readNotification: (id: string) => request("PATCH", `${portal}/notifications/${encodeURIComponent(id)}/read`, done, {}),
  readAllNotifications: () => request("POST", `${portal}/notifications/read`, done, {}),

  payments: () => request("GET", "/api/ops/payments", p.opsPaymentsSchema),
  paymentDetail: (id: string) => request("GET", `/api/ops/payments/${encodeURIComponent(id)}`, p.opsPaymentDetailSchema),
  approve: (id: string) => request("POST", `/api/ops/payments/${encodeURIComponent(id)}/approve`, p.opsPaymentDetailSchema, {}),
  reject: (id: string, reason: string) => request("POST", `/api/ops/payments/${encodeURIComponent(id)}/reject`, p.opsPaymentDetailSchema, { reason }),
  cancelRegistration: (eventId: string, id: string) => request("PATCH", `/api/events/${encodeURIComponent(eventId)}/participants/${encodeURIComponent(id)}`, done, { registrationStatus: "CANCELLED" }),
  accounts: () => request("GET", "/api/ops/accounts", z.array(p.participantAccountSchema)),
  provision: (input: { rows: p.AccountRow[]; check: boolean; renew: boolean; invite: boolean }) => request("POST", "/api/ops/accounts", z.array(p.accountResultSchema), input),
  invitationSetup: () => request("GET", "/api/ops/accounts/invitations", p.invitationSetupSchema),
  queueInvitations: (input: { participantIds: string[]; again: boolean }) => request("POST", "/api/ops/accounts/invitations", z.object({ queued: z.number() }), input),
  sendInvitations: () => request("POST", "/api/ops/accounts/invitations/send", p.sendReportSchema, {}),
  newPassword: (participantId: string) => request("POST", `/api/ops/accounts/${encodeURIComponent(participantId)}/password`, p.accountResultSchema, {}),
  opsAnnouncements: () => request("GET", "/api/ops/announcements", p.opsAnnouncementsSchema),
  saveAnnouncement: (id: string | undefined, input: object) =>
    request(id ? "PATCH" : "POST", `/api/ops/announcements${id ? `/${encodeURIComponent(id)}` : ""}`, p.opsAnnouncementSchema, input),
  publishAnnouncement: (id: string, publishAt?: string) => request("POST", `/api/ops/announcements/${encodeURIComponent(id)}/publish`, p.opsAnnouncementSchema, { publishAt: publishAt ?? null }),
  archiveAnnouncement: (id: string) => request("POST", `/api/ops/announcements/${encodeURIComponent(id)}/archive`, p.opsAnnouncementSchema, {}),
  settings: (id: string) => request("GET", ops(id, "portal"), p.portalSettingsSchema),
  saveSettings: (id: string, input: object) => request("PATCH", ops(id, "portal"), p.portalSettingsSchema, input),
  content: <K extends p.ContentKind>(id: string, kind: K) => request("GET", ops(id, `content/${kind}`), z.array(p.contentSchemas[kind]) as unknown as z.ZodType<p.ContentItem<K>[]>),
  saveContent: (id: string, kind: p.ContentKind, itemId: string | undefined, input: object) => request(itemId ? "PATCH" : "POST", ops(id, `content/${kind}${itemId ? `/${itemId}` : ""}`), done, input),
  reorderContent: (id: string, kind: p.ContentKind, ids: string[]) => request("PATCH", ops(id, `content/${kind}`), done, { ids }),
  deleteContent: (id: string, kind: p.ContentKind, itemId: string) => request("DELETE", ops(id, `content/${kind}/${itemId}`), done),
};

export async function uploadPoster(eventId: string, file: File): Promise<void> {
  const token = await accessToken();
  const body = new FormData();
  body.set("poster", file);
  const { response, json } = await send(apiBaseUrl + ops(eventId, "poster"), { method: "POST", credentials: apiBaseUrl ? "omit" : "same-origin", headers: token ? { Authorization: `Bearer ${token}` } : {}, body }, LIMIT.file);
  if (response.status === 413) throw new ApiError("VALIDATION", "The picture is too large.");
  if (!response.ok) throw problemIn(response.status, json);
}

/** Uses the older request object, because fetch can't say how much of a file has gone out. */
export async function uploadReceipt(eventId: string, { file, reference, again, onProgress }: { file: File; reference: string; again: boolean; onProgress: (share: number) => void }): Promise<p.Payment> {
  const token = await accessToken();
  const body = new FormData();
  body.set("receipt", file);
  if (reference) body.set("reference", reference);
  return new Promise((resolve, reject) => {
    const sending = new XMLHttpRequest();
    sending.open("POST", apiBaseUrl + event(eventId, again ? "/payment/resubmit" : "/payment/receipt"));
    if (token) sending.setRequestHeader("Authorization", `Bearer ${token}`);
    sending.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    sending.onerror = () => reject(new ApiError("NETWORK", "Couldn't reach the server. Check the connection and try again."));
    sending.timeout = LIMIT.file;
    sending.ontimeout = () => reject(new ApiError("NETWORK", slowChange));
    sending.onload = () => {
      let json: unknown;
      try {
        json = JSON.parse(sending.responseText);
      } catch {}
      if (sending.status === 413) return reject(new ApiError("VALIDATION", "The file is too large."));
      if (sending.status < 200 || sending.status >= 300) return reject(problemIn(sending.status, json));
      const parsed = z.object({ data: p.paymentSchema }).safeParse(json);
      if (parsed.success) resolve(parsed.data.data);
      else reject(new ApiError("CONTRACT", "The server sent data in a form this page doesn't recognise."));
    };
    sending.send(body);
  });
}
