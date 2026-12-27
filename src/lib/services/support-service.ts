import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { z } from "zod";
import { SUPPORT_FILES, supportStore } from "@/lib/supabase/admin";
import { camel } from "@/lib/utils/case";
import { Problem } from "@/lib/utils/errors";
import { fileType } from "@/lib/utils/file-type";
import { uuid } from "@/lib/validations/common";
import { answerRule, type answerInput, type categoryInput, type replyInput, type supportSettingsInput, type ticketChanges, type ticketInput } from "@/lib/validations/support";
import * as s from "@/types/support";
import { call, read, readAll } from "./database";
import { shape } from "./portal-service";
import { emailReady } from "./support-email";

type FieldRow = { id: string; field_label: string; field_type: string; is_required: boolean; help: string | null; options: string[]; validation_rules: { min?: number; max?: number }; display_order: number };
type CategoryRow = Record<string, unknown> & { support_category_fields: FieldRow[] };

export async function listCategories(db: SupabaseClient, { active = false } = {}): Promise<s.SupportCategory[]> {
  const query = db.from("support_categories").select("*, support_category_fields(*)");
  const { rows } = await read<CategoryRow[]>((active ? query.eq("is_active", true) : query).order("display_order").order("name"));
  return rows.map(({ support_category_fields: fields, ...row }) => s.supportCategorySchema.parse({
    ...camel(row),
    fields: fields.sort((a, b) => a.display_order - b.display_order).map((f) => ({
      id: f.id, label: f.field_label, type: f.field_type, required: f.is_required, help: f.help, options: f.options, min: f.validation_rules.min ?? null, max: f.validation_rules.max ?? null,
    })),
  }));
}

export async function getSettings(db: SupabaseClient): Promise<s.SupportSettings> {
  const { rows } = await read<unknown>(db.from("support_settings").select("*").single());
  return s.supportSettingsSchema.parse(camel(rows));
}
const limits = async (db: SupabaseClient) => {
  const { maxFileMb, maxFiles } = await getSettings(db);
  return { maxFileMb, maxFiles };
};
export async function getSupportHome(db: SupabaseClient) {
  const [categories, files] = await Promise.all([listCategories(db, { active: true }), limits(db)]);
  return { categories, ...files };
}

/** Both lists and both ticket pages: whose tickets these are follows from who asks. */
async function ticketRows(db: SupabaseClient) {
  await call(db, "close_resolved_support_tickets");
  return readAll<unknown>((from, to) => db.from("support_ticket_details").select("*", { count: "exact" }).order("updated_at", { ascending: false }).order("id").range(from, to));
}
export const listMyTickets = async (db: SupabaseClient) => shape(s.ticketSchema, await ticketRows(db));
export async function listOpsTickets(db: SupabaseClient, admin: boolean): Promise<z.output<typeof s.opsTicketsSchema>> {
  const [rows, { count }] = await Promise.all([ticketRows(db), read<unknown>(db.from("support_category_agents").select("category_id", { count: "exact", head: true }))]);
  return { tickets: shape(s.opsTicketSchema, rows), handles: admin || count > 0 || rows.length > 0 };
}

async function detail(db: SupabaseClient, id: string) {
  await call(db, "close_resolved_support_tickets");
  const about = (table: string, columns = "*") => db.from(table).select(columns).eq("ticket_id", id);
  const [ticket, answers, messages, attachments, activity, files] = await Promise.all([
    read<unknown>(db.from("support_ticket_details").select("*").eq("id", id).maybeSingle()),
    read<unknown[]>(about("support_ticket_field_values", "label, value").order("display_order")),
    readAll<unknown>((from, to) => db.from("support_message_details").select("*", { count: "exact" }).eq("ticket_id", id).order("created_at").order("id").range(from, to)),
    readAll<unknown>((from, to) => db.from("support_attachments").select("id, message_id, original_filename, mime_type, file_size, created_at", { count: "exact" }).eq("ticket_id", id).order("created_at").order("id").range(from, to)),
    readAll<unknown>((from, to) => db.from("support_activity_details").select("*", { count: "exact" }).eq("ticket_id", id).order("created_at").order("id").range(from, to)),
    limits(db),
  ]);
  if (!ticket.rows) throw new Problem("NOT_FOUND", "This ticket doesn't exist, or it isn't yours to see.");
  return { ticket: camel(ticket.rows), answers: answers.rows, messages: messages.map(camel), attachments: attachments.map(camel), activity: activity.map(camel), ...files };
}
export async function getMyTicket(db: SupabaseClient, id: string): Promise<s.TicketDetail> {
  const found = s.ticketDetailSchema.parse(await detail(db, id));
  if (found.ticket.hasNewReply) await call(db, "see_support_ticket", { p_ticket_id: id });
  return found;
}
export const getOpsTicket = async (db: SupabaseClient, id: string): Promise<s.OpsTicketDetail> => s.opsTicketDetailSchema.parse(await detail(db, id));

export async function createTicket(db: SupabaseClient, { requestId, categoryId, ...input }: z.output<typeof ticketInput>) {
  const category = (await listCategories(db, { active: true })).find((c) => c.id === categoryId);
  if (!category) throw new Problem("VALIDATION_ERROR", "This category isn't available any more. Choose another one.");
  const problems = category.fields.flatMap((field) => {
    const checked = answerRule(field).safeParse(input.answers[field.id] ?? "");
    return checked.success ? [] : [{ path: `answers.${field.id}`, message: `${field.label}: ${checked.error.issues[0]?.message}` }];
  });
  if (problems[0]) throw new Problem("VALIDATION_ERROR", problems[0].message, problems);
  const id = await call<string>(db, "create_support_ticket", { p_request_id: requestId, p_category_id: categoryId, p_input: input });
  const { rows } = await read<unknown>(db.from("support_ticket_details").select("*").eq("id", id).single());
  return s.ticketSchema.parse(camel(rows));
}

export const replyToMyTicket = async (db: SupabaseClient, id: string, { requestId, message }: z.output<typeof replyInput>) =>
  ({ id: await call<string>(db, "reply_to_my_support_ticket", { p_ticket_id: id, p_request_id: requestId, p_message: message }) });
export const answerTicket = async (db: SupabaseClient, id: string, { requestId, message, internal, status }: z.output<typeof answerInput>) =>
  ({ id: await call<string>(db, "answer_support_ticket", { p_ticket_id: id, p_request_id: requestId, p_message: message, p_internal: internal, p_status: status ?? null }) });
export const changeTicket = (db: SupabaseClient, id: string, changes: z.output<typeof ticketChanges>) => call<void>(db, "update_support_ticket", { p_ticket_id: id, p_changes: changes });

/** A form with `file`, and `messageId` when it belongs to a reply. Checked here, stored privately, then recorded as the caller. */
export async function attachFile(db: SupabaseClient, ticketId: string, request: Request) {
  // Asked as the caller, so a stranger's ticket is refused before anything is read or stored.
  const [{ rows }, { maxFileMb }] = await Promise.all([read<unknown>(db.from("support_tickets").select("id").eq("id", ticketId).maybeSingle()), getSettings(db)]);
  if (!rows) throw new Problem("NOT_FOUND", "This ticket doesn't exist, or it isn't yours to see.");
  const max = maxFileMb * 1024 * 1024;
  const tooLarge = new Problem("VALIDATION_ERROR", `The file is larger than ${maxFileMb} MB.`);
  if (Number(request.headers.get("content-length") ?? 0) > max + 20_000) throw tooLarge;
  const form = await request.formData().catch(() => {
    throw new Problem("BAD_REQUEST", "Send the file as a form.");
  });
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) throw new Problem("VALIDATION_ERROR", "Choose a file first.");
  if (file.size > max) throw tooLarge;
  const messageId = form.get("messageId") ? uuid.safeParse(form.get("messageId")) : undefined;
  if (messageId && !messageId.success) throw new Problem("NOT_FOUND", "The message this file belongs to doesn't exist.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = fileType(bytes);
  if (!kind) throw new Problem("VALIDATION_ERROR", "This isn't a JPG, PNG, WebP or PDF file. Choose another one.");

  const path = `${ticketId}/${randomUUID()}.${kind.extension}`;
  const store = supportStore();
  const { error } = await store.upload(path, bytes, { contentType: kind.type, upsert: false });
  if (error) {
    console.error("Storing a support file failed:", error);
    throw new Problem("SERVICE_UNAVAILABLE", "The file couldn't be stored. Try again in a moment.");
  }
  try {
    return { id: await call<string>(db, "attach_support_file", { p_ticket_id: ticketId, p_message_id: messageId?.data ?? null, p_path: path, p_file_name: file.name }) };
  } catch (problem) {
    await store.remove([path]);
    throw problem;
  }
}

/** An address that works for a minute. Made as the caller, so storage checks whether they may see the file. */
export async function fileUrl(db: SupabaseClient, id: string) {
  const { rows } = await read<{ storage_path: string } | null>(db.from("support_attachments").select("storage_path").eq("id", id).maybeSingle());
  if (!rows) throw new Problem("NOT_FOUND", "This file doesn't exist.");
  const { data, error } = await db.storage.from(SUPPORT_FILES).createSignedUrl(rows.storage_path, 60);
  if (error) {
    console.error("Opening a support file failed:", error);
    throw new Problem("SERVICE_UNAVAILABLE", "The file can't be opened now. Try again in a moment.");
  }
  return { url: data.signedUrl };
}

// For admins ---------------------------------------------------------------------------

export async function saveCategory(db: SupabaseClient, id: string | null, input: z.output<typeof categoryInput>) {
  return { id: await call<string>(db, "save_support_category", { p_id: id, p_input: input }) };
}
export async function listAgents(db: SupabaseClient): Promise<s.SupportAgent[]> {
  const [people, links] = await Promise.all([
    readAll<{ id: string; full_name: string; email: string; role: "ADMIN" | "STAFF" }>((from, to) => db.from("profiles").select("id, full_name, email, role", { count: "exact" }).neq("role", "PARTICIPANT").order("full_name").order("id").range(from, to)),
    readAll<{ user_id: string; category_id: string }>((from, to) => db.from("support_category_agents").select("*", { count: "exact" }).order("user_id").order("category_id").range(from, to)),
  ]);
  return people.map(({ id, full_name: name, email, role }) => ({ id, name, email, role, categoryIds: links.filter((link) => link.user_id === id).map((link) => link.category_id) }));
}
export const setAgent = (db: SupabaseClient, id: string, categoryIds: string[]) => call<void>(db, "set_support_agent", { p_user_id: id, p_category_ids: categoryIds });
export async function saveSettings(db: SupabaseClient, input: z.output<typeof supportSettingsInput>) {
  await call(db, "save_support_settings", { p: input });
  return getSettings(db);
}
export const getMetrics = async (db: SupabaseClient) => s.supportMetricsSchema.parse(await call(db, "support_metrics"));

/** The newest that haven't gone out. */
export async function listUnsentEmails(db: SupabaseClient): Promise<s.SupportEmails> {
  const { rows } = await read<unknown[]>(db.from("support_notification_logs").select("*").neq("delivery_status", "SENT").order("created_at", { ascending: false }).limit(100));
  return s.supportEmailsSchema.parse({ ready: emailReady(), unsent: rows.map(camel) });
}
export const retryEmail = (db: SupabaseClient, id: string) => call<void>(db, "retry_support_email", { p_id: id });
