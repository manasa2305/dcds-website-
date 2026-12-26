import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Goodie } from "@/types";
import { call, readAll } from "./database";

export type GoodieRow = {
  id: string; event_id: string; item_name: string; description: string; initial_stock: number; total_stock: number; available_stock: number;
  max_per_person: number; low_stock_at: number; staff_can_issue: boolean;
};

export const toGoodie = (row: GoodieRow): Goodie => ({
  id: row.id, eventId: row.event_id, name: row.item_name, description: row.description,
  initialStock: row.initial_stock, totalStock: row.total_stock, distributed: row.total_stock - row.available_stock, remaining: row.available_stock,
  maxPerParticipant: row.max_per_person, lowStockAt: row.low_stock_at, staffCanIssue: row.staff_can_issue,
});

export async function listGoodies(db: SupabaseClient, eventId: string): Promise<Goodie[]> {
  const rows = await readAll<GoodieRow>((from, to) =>
    db.from("goodies").select("*", { count: "exact" }).eq("event_id", eventId).order("created_at").order("id").range(from, to));
  return rows.map(toGoodie);
}

export const createGoodie = async (db: SupabaseClient, eventId: string, input: Record<string, unknown>) =>
  toGoodie(await call<GoodieRow>(db, "create_goodie", { p_event_id: eventId, p_input: input }));

export const updateGoodie = async (db: SupabaseClient, eventId: string, goodieId: string, input: Record<string, unknown>) =>
  toGoodie(await call<GoodieRow>(db, "update_goodie", { p_event_id: eventId, p_goodie_id: goodieId, p_input: input }));

export const adjustStock = async (db: SupabaseClient, eventId: string, goodieId: string, quantity: number, reason?: string | null) =>
  toGoodie(await call<GoodieRow>(db, "adjust_stock", { p_event_id: eventId, p_goodie_id: goodieId, p_quantity: quantity, p_reason: reason ?? null }));
