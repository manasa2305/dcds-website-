import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { RECEIPTS, receiptStore } from "@/lib/supabase/admin";
import { camel } from "@/lib/utils/case";
import { Problem } from "@/lib/utils/errors";
import { RECEIPT_MAX, receiptReference } from "@/lib/validations/portal";
import * as p from "@/types/portal";
import type { z } from "zod";
import type { paymentQuery } from "@/lib/validations/portal";
import { call, read, readAll } from "./database";
import { getPortalEvent, requireRegistration, shape } from "./portal-service";

const MAX_RECEIPTS = 10;

export async function getPayment(db: SupabaseClient, eventId: string): Promise<z.output<typeof p.paymentSchema>> {
  const registration = await requireRegistration(db, eventId);
  const [{ rows }, event] = await Promise.all([
    read<unknown[]>(db.from("payment_submissions").select("*").eq("registration_id", registration.id).order("uploaded_at", { ascending: false })),
    getPortalEvent(db, eventId),
  ]);
  const submissions = shape(p.submissionSchema, rows);
  // The database applies the same rules again when the receipt is recorded.
  const reason =
    registration.registrationStatus === "CANCELLED" ? "This registration was cancelled."
    : registration.paymentStatus === "NOT_REQUIRED" ? "There is nothing to pay for this registration."
    : registration.paymentStatus === "APPROVED" ? "Your payment is already approved."
    : submissions.length >= MAX_RECEIPTS ? `You have sent ${MAX_RECEIPTS} receipts for this registration. Contact the organisers.`
    : !submissions.length && event.paymentDeadline && Date.parse(event.paymentDeadline) <= Date.now() ? "The payment deadline has passed. Contact the organisers."
    : null;
  return { registration, submissions, canUpload: !reason, reason };
}

/** The type according to the file's own bytes. Its name and what the browser says about it prove nothing. */
function typeOf(bytes: Uint8Array): { type: string; extension: string } | undefined {
  const starts = (...values: number[]) => values.every((value, i) => bytes[i] === value);
  const end = Buffer.from(bytes.subarray(-1024));
  if (starts(0xff, 0xd8, 0xff)) return { type: "image/jpeg", extension: "jpg" };
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) && end.includes("IEND")) return { type: "image/png", extension: "png" };
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d) && end.includes("%%EOF")) return { type: "application/pdf", extension: "pdf" };
}

/** Checks the file, stores it privately and records it. Earlier receipts are kept. */
export async function uploadReceipt(db: SupabaseClient, userId: string, eventId: string, request: Request, { afterRejection = false } = {}) {
  const payment = await getPayment(db, eventId);
  if (!payment.canUpload) throw new Problem("VALIDATION_ERROR", payment.reason ?? "Nothing can be uploaded now.");
  if (afterRejection && payment.registration.paymentStatus !== "REJECTED") throw new Problem("VALIDATION_ERROR", "Your last receipt hasn't been rejected.");

  // Refused by its stated size before it is read, with some room for what surrounds the file.
  if (Number(request.headers.get("content-length") ?? 0) > RECEIPT_MAX + 20_000) throw new Problem("VALIDATION_ERROR", "The file is larger than 4 MB.");
  const form = await request.formData().catch(() => {
    throw new Problem("BAD_REQUEST", "Send the receipt as a form with a file.");
  });
  const file = form.get("receipt");
  if (!(file instanceof File) || !file.size) throw new Problem("VALIDATION_ERROR", "Choose a file first.");
  if (file.size > RECEIPT_MAX) throw new Problem("VALIDATION_ERROR", "The file is larger than 4 MB.");
  const reference = receiptReference.safeParse(form.get("reference") ?? undefined);
  if (!reference.success) throw new Problem("VALIDATION_ERROR", reference.error.issues[0]?.message ?? "Check the reference.");

  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = typeOf(bytes);
  if (!kind) throw new Problem("VALIDATION_ERROR", "This isn't a JPG, PNG or PDF file. Choose another one.");

  const path = `${userId}/${payment.registration.id}/${randomUUID()}.${kind.extension}`;
  const store = receiptStore();
  const { error } = await store.upload(path, bytes, { contentType: kind.type, upsert: false });
  if (error) {
    console.error("Storing a receipt failed:", error);
    throw new Problem("SERVICE_UNAVAILABLE", "The receipt couldn't be stored. Try again in a moment.");
  }
  try {
    await call(db, "submit_payment", { p_event_id: eventId, p_path: path, p_file_name: file.name, p_reference: reference.data ?? null });
  } catch (problem) {
    await store.remove([path]);
    throw problem;
  }
  return getPayment(db, eventId);
}

/** An address that works for a minute. Made as the caller, so storage checks whether they may see the file. */
export async function receiptUrl(db: SupabaseClient, submissionId: string): Promise<string> {
  const { rows } = await read<{ receipt_storage_path: string } | null>(db.from("payment_submissions").select("receipt_storage_path").eq("id", submissionId).maybeSingle());
  if (!rows) throw new Problem("NOT_FOUND", "This receipt doesn't exist.");
  const { data, error } = await db.storage.from(RECEIPTS).createSignedUrl(rows.receipt_storage_path, 60);
  if (error) {
    console.error("Opening a receipt failed:", error);
    throw new Problem("SERVICE_UNAVAILABLE", "The receipt can't be opened now. Try again in a moment.");
  }
  return data.signedUrl;
}

// For admins ---------------------------------------------------------------------------

type AwaitingRow = { id: string; event_id: string; registration_number: string; full_name: string; email: string | null; phone: string | null; amount_due: number; created_at: string };

export async function listPayments(db: SupabaseClient, filter: z.output<typeof paymentQuery>): Promise<p.OpsPayments> {
  const [rows, waiting, events] = await Promise.all([
    readAll<unknown>((from, to) => {
      const query = db.from("payment_details").select("*", { count: "exact" });
      return (filter.eventId ? query.eq("event_id", filter.eventId) : query).order("uploaded_at", { ascending: false }).order("id").range(from, to);
    }),
    readAll<AwaitingRow>((from, to) => {
      const query = db.from("registration_details").select("id, event_id, registration_number, full_name, email, phone, amount_due, created_at", { count: "exact" }).eq("payment_status", "PENDING").neq("registration_status", "CANCELLED");
      return (filter.eventId ? query.eq("event_id", filter.eventId) : query).order("created_at").order("id").range(from, to);
    }),
    readAll<{ id: string; name: string }>((from, to) => db.from("events").select("id, name", { count: "exact" }).order("event_date").order("id").range(from, to)),
  ]);
  const all = shape(p.opsPaymentSchema, rows);
  const names = new Map(events.map((event) => [event.id, event.name]));
  const sent = new Set(all.map((payment) => payment.registrationId));
  const awaiting = waiting.filter((row) => !sent.has(row.id)).map((row) => {
    const { id, ...rest } = camel(row) as { id: string } & Record<string, unknown>;
    return { ...rest, registrationId: id, eventName: names.get(row.event_id) ?? "" } as p.OpsPayments["awaiting"][number];
  });
  // Receipts that were replaced before anyone looked are history, not work, so they aren't counted.
  const counted = (list: p.OpsPayment[], status: string) => list.filter((payment) => payment.status === status).length;
  const byEvent = events.flatMap(({ id, name }) => {
    const mine = all.filter((payment) => payment.eventId === id);
    const none = awaiting.filter((row) => row.eventId === id).length;
    if (!mine.length && !none) return [];
    return [{
      eventId: id, eventName: name, pending: counted(mine, "PENDING"), approved: counted(mine, "APPROVED"), rejected: counted(mine, "REJECTED"), awaiting: none,
      amountApproved: mine.filter((payment) => payment.status === "APPROVED").reduce((sum, payment) => sum + payment.amount, 0),
    }];
  });
  const totals = { pending: counted(all, "PENDING"), approved: counted(all, "APPROVED"), rejected: counted(all, "REJECTED") };
  return {
    payments: all.filter((payment) => (filter.status ? payment.status === filter.status : payment.status !== "SUPERSEDED")),
    awaiting, byEvent, totals: { ...totals, total: totals.pending + totals.approved + totals.rejected },
  };
}

export async function getPaymentDetail(db: SupabaseClient, id: string) {
  const { rows } = await read<{ registration_id: string } | null>(db.from("payment_details").select("*").eq("id", id).maybeSingle());
  if (!rows) throw new Problem("NOT_FOUND", "This payment doesn't exist.");
  const [history, url] = await Promise.all([
    read<unknown[]>(db.from("payment_submissions").select("*").eq("registration_id", rows.registration_id).order("uploaded_at", { ascending: false })),
    receiptUrl(db, id),
  ]);
  return { payment: p.opsPaymentSchema.parse(camel(rows)), history: shape(p.submissionSchema, history.rows), receiptUrl: url };
}
