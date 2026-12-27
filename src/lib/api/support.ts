import { z } from "zod";
import { accessToken } from "@/lib/supabase/client";
import * as s from "@/types/support";
import { apiBaseUrl } from "./config";
import { ApiError } from "./errors";
import { problemIn, request } from "./http";

const done = z.unknown();
const at = (...parts: string[]) => parts.map(encodeURIComponent).join("/");
export type Side = "portal" | "ops";
const base = (side: Side) => `/api/${side}/support`;

export const supportApi = {
  home: () => request("GET", "/api/portal/support/categories", s.supportHomeSchema),
  tickets: () => request("GET", "/api/portal/support/tickets", z.array(s.ticketSchema)),
  ticket: (id: string) => request("GET", `/api/portal/support/${at("tickets", id)}`, s.ticketDetailSchema),
  create: (input: object) => request("POST", "/api/portal/support/tickets", s.ticketSchema, input),
  reply: (id: string, input: object) => request("POST", `/api/portal/support/${at("tickets", id, "messages")}`, s.sentSchema, input),
  file: (side: Side, id: string) => request("GET", `${base(side)}/${at("attachments", id)}`, z.object({ url: z.string() })),

  queue: () => request("GET", "/api/ops/support/tickets", s.opsTicketsSchema),
  opsTicket: (id: string) => request("GET", `/api/ops/support/${at("tickets", id)}`, s.opsTicketDetailSchema),
  change: (id: string, changes: object) => request("PATCH", `/api/ops/support/${at("tickets", id)}`, done, changes),
  answer: (id: string, input: object) => request("POST", `/api/ops/support/${at("tickets", id, "messages")}`, s.sentSchema, input),
  categories: () => request("GET", "/api/ops/support/categories", z.array(s.supportCategorySchema)),
  saveCategory: (id: string | undefined, input: object) => request(id ? "PATCH" : "POST", `/api/ops/support/categories${id ? `/${at(id)}` : ""}`, done, input),
  agents: () => request("GET", "/api/ops/support/agents", z.array(s.supportAgentSchema)),
  setAgent: (id: string, categoryIds: string[]) => request("PATCH", `/api/ops/support/${at("agents", id)}`, done, { categoryIds }),
  settings: () => request("GET", "/api/ops/support/settings", s.supportSettingsSchema),
  saveSettings: (input: object) => request("PATCH", "/api/ops/support/settings", s.supportSettingsSchema, input),
  metrics: () => request("GET", "/api/ops/support/metrics", s.supportMetricsSchema),
  emails: () => request("GET", "/api/ops/support/emails", s.supportEmailsSchema),
  retryEmail: (id: string) => request("POST", `/api/ops/support/${at("emails", id, "retry")}`, done, {}),
};

async function sendFile(side: Side, ticketId: string, messageId: string | undefined, file: File) {
  const token = await accessToken();
  const body = new FormData();
  body.set("file", file);
  if (messageId) body.set("messageId", messageId);
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}${base(side)}/${at("tickets", ticketId, "attachments")}`, { method: "POST", credentials: apiBaseUrl ? "omit" : "same-origin", headers: token ? { Authorization: `Bearer ${token}` } : {}, body });
  } catch {
    throw new ApiError("NETWORK", "Couldn't reach the server.");
  }
  if (response.status === 413) throw new ApiError("VALIDATION", "The file is too large.");
  if (!response.ok) throw problemIn(response.status, await response.json().catch(() => undefined));
}

/** One after the other. What they belong to is saved already, so a file that fails is told and doesn't stop the rest. */
export async function sendFiles(side: Side, ticketId: string, messageId: string | undefined, files: File[]): Promise<string[]> {
  const problems: string[] = [];
  for (const file of files) {
    await sendFile(side, ticketId, messageId, file).catch((error: unknown) => problems.push(`${file.name}: ${error instanceof ApiError ? error.message : "it couldn't be sent."}`));
  }
  return problems;
}
