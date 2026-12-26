import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Distribution } from "@/types";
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
