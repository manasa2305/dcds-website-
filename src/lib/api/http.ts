import { z } from "zod";
import { accessToken } from "@/lib/supabase/client";
import * as s from "@/types/schemas";
import { apiBaseUrl } from "./config";
import type { EventOpsApi } from "./contract";
import { agreed, proposed } from "./endpoints";
import { ApiError, type ApiErrorCode } from "./errors";

const byStatus: Record<number, [ApiErrorCode, string]> = {
  400: ["VALIDATION", "The server rejected some of the details. Check them and try again."],
  401: ["UNAUTHENTICATED", "Your session has ended. Sign in again."],
  403: ["FORBIDDEN", "You don't have access to this."],
  404: ["NOT_FOUND", "The server couldn't find this. It may have been removed."],
  405: ["NOT_IMPLEMENTED", "The server doesn't support this action yet."],
  409: ["DUPLICATE", "This conflicts with a record that already exists."],
  422: ["VALIDATION", "The server rejected some of the details. Check them and try again."],
  501: ["NOT_IMPLEMENTED", "The server doesn't support this action yet."],
};

const errorBody = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
const knownCodes: readonly string[] = [
  "UNAUTHENTICATED", "FORBIDDEN", "NOT_FOUND", "VALIDATION", "DUPLICATE", "OUT_OF_STOCK", "LIMIT_REACHED", "NOT_IMPLEMENTED",
] satisfies ApiErrorCode[];

type Method = "GET" | "POST" | "PATCH" | "DELETE";

/** What went wrong, from an answer that wasn't a success. */
export function problemIn(status: number, json: unknown): ApiError {
  const told = errorBody.safeParse(json);
  if (told.success) {
    const code = knownCodes.includes(told.data.error.code) ? (told.data.error.code as ApiErrorCode) : (byStatus[status]?.[0] ?? "SERVER");
    return new ApiError(code, told.data.error.message);
  }
  // A 404 that isn't in the agreed form comes from the web server: there is no such route.
  if (status === 404) return new ApiError("NOT_IMPLEMENTED", "The server doesn't support this yet.");
  const [code, message] = byStatus[status] ?? ["SERVER", "The server had a problem. Try again in a moment."];
  return new ApiError(code, message);
}

/** Success is `{ data }`, failure is `{ error: { code, message } }`. */
export async function request<T>(method: Method, path: string, schema: z.ZodType<T>, body?: unknown): Promise<T> {
  const token = await accessToken();
  let response: Response;
  try {
    response = await fetch(apiBaseUrl + path, {
      method,
      credentials: apiBaseUrl ? "omit" : "same-origin",
      headers: {
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("NETWORK", "Couldn't reach the server. Check the connection and try again.");
  }

  const json: unknown = response.status === 204 ? { data: undefined } : await response.json().catch(() => undefined);

  if (!response.ok) throw problemIn(response.status, json);

  const parsed = z.object({ data: schema }).safeParse(json);
  if (!parsed.success) {
    console.error(`${method} ${path} did not match the agreed format:\n${z.prettifyError(parsed.error)}`);
    throw new ApiError("CONTRACT", "The server sent data in a form this page doesn't recognise.");
  }
  return parsed.data.data as T;
}

const get = <T>(path: string, schema: z.ZodType<T>) => request("GET", path, schema);
const post = <T>(path: string, schema: z.ZodType<T>, body: unknown) => request("POST", path, schema, body);
const patch = <T>(path: string, schema: z.ZodType<T>, body: unknown) => request("PATCH", path, schema, body);

export const httpApi: EventOpsApi = {
  getSession: () => get(proposed.session, s.sessionUserSchema),

  listEvents: () => get(agreed.events, z.array(s.eventSchema)),
  getEvent: (id) => get(agreed.event(id), s.eventSchema),
  createEvent: (input) => post(agreed.events, s.eventSchema, input),
  updateEvent: (id, input) => patch(agreed.event(id), s.eventSchema, input),

  listParticipants: (id) => get(agreed.participants(id), z.array(s.participantSchema)),
  createParticipant: (id, input) => post(agreed.participants(id), s.participantSchema, input),
  updateParticipant: (id, participantId, input) => patch(proposed.participant(id, participantId), s.participantSchema, input),
  deleteParticipant: async (id, participantId) => {
    await request("DELETE", proposed.participant(id, participantId), z.unknown());
  },
  importParticipants: (id, participants) => post(proposed.importParticipants(id), s.importResultSchema, { participants }),

  listAttendance: (id) => get(agreed.attendance(id), z.array(s.attendanceRecordSchema)),
  checkIn: (id, participantId) => post(agreed.checkIn(id), s.checkInResultSchema, { participantId }),
  scan: (id, token) => post(agreed.scan(id), s.checkInResultSchema, { token }),
  getOfflineRoster: (id) => get(agreed.offlineRoster(id), z.array(s.offlineRosterEntrySchema)),
  syncOfflineScans: (id, scans) => post(agreed.syncScans(id), s.offlineSyncResponseSchema, { scans }),
  issueRotatingQr: (registrationId) => post(agreed.registrationQr(registrationId), s.rotatingQrTokenSchema, {}),
  askEventInsights: (id, question) => post(agreed.insights(id), s.eventInsightResponseSchema, { question }),

  listGoodies: (id) => get(agreed.goodies(id), z.array(s.goodieSchema)),
  createGoodie: (id, input) => post(agreed.goodies(id), s.goodieSchema, input),
  updateGoodie: (id, goodieId, input) => patch(proposed.goodie(id, goodieId), s.goodieSchema, input),
  addStock: (id, goodieId, quantity) => post(proposed.goodieStock(id, goodieId), s.goodieSchema, { quantity }),
  issueGoodie: (id, input) => post(agreed.issue(id), s.distributionSchema, input),
  listDistributions: (id) => get(proposed.distributions(id), z.array(s.distributionSchema)),

  getDashboardStats: (id) => get(agreed.dashboardStats(id), s.dashboardStatsSchema),
  getReport: (id, filter) => get(agreed.report(id, filter), s.reportSchema),

  listStaff: () => get(proposed.staff, z.array(s.staffMemberSchema)),
  createStaff: (input) => post(proposed.staff, s.staffMemberSchema, input),
  updateStaff: (id, input) => patch(proposed.staffMember(id), s.staffMemberSchema, input),
};
