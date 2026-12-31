import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Distribution, GoodieScanResult } from "@/types";
import { refusals } from "./attendance-service";
import { call, readAll } from "./database";

/** A row of the issue_details view. */
export type IssueRow = {
  id: string; event_id: string; registration_id: string; goodie_id: string; quantity: number; issued_at: string;
  code: string; registration_number: string; full_name: string; item_name: string; issued_by_name: string | null;
};

export const toDistribution = (row: IssueRow): Distribution & { registrationNumber: string } => ({
  id: row.id, eventId: row.event_id, participantId: row.registration_id, participantName: row.full_name, participantCode: row.code,
  registrationNumber: row.registration_number, goodieId: row.goodie_id, goodieName: row.item_name,
  quantity: row.quantity, issuedBy: row.issued_by_name ?? "Unknown", issuedAt: row.issued_at,
});

export async function listDistributions(db: SupabaseClient, eventId: string) {
  const rows = await readAll<IssueRow>((from, to) =>
    db.from("issue_details").select("*", { count: "exact" }).eq("event_id", eventId).order("issued_at", { ascending: false }).order("id").range(from, to));
  return rows.map(toDistribution);
}

export async function issueGoodie(db: SupabaseClient, eventId: string, input: { registrationId: string; goodieId: string; quantity: number; requestId?: string }) {
  const { repeated, issue } = await call<{ repeated: boolean; issue: IssueRow }>(db, "issue_goodie", {
    p_event_id: eventId, p_registration_id: input.registrationId, p_goodie_id: input.goodieId, p_quantity: input.quantity, p_request_id: input.requestId ?? null,
  });
  return { repeated, distribution: toDistribution(issue) };
}

type Scanned = { outcome: "ISSUED"; repeated: boolean; issue: IssueRow; present: boolean } | Extract<GoodieScanResult, { outcome: "INVALID" }>;

/** One of an item, for whoever holds the pass. Limits and stock are refused in the same way as by hand. */
export async function issueByPass(db: SupabaseClient, eventId: string, input: { token: string; goodieId: string; requestId?: string }): Promise<{ result: GoodieScanResult; message: string }> {
  const answer = await call<Scanned>(db, "issue_goodie_by_qr", { p_event_id: eventId, p_token: input.token, p_goodie_id: input.goodieId, p_request_id: input.requestId ?? null });
  if (answer.outcome === "INVALID") return { result: answer, message: refusals[answer.reason] };
  return { result: { outcome: "ISSUED", distribution: toDistribution(answer.issue), present: answer.present }, message: answer.repeated ? "Already issued by this request. Nothing more was given out." : "Issued." };
}
