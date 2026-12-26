import "server-only";
import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";
import type { Pagination } from "@/lib/utils/api-response";
import { fromDatabase } from "@/lib/utils/errors";

type Answer = { data: unknown; error: PostgrestError | null; count?: number | null; status?: number };

/** Calls a database function as the signed-in person. */
export async function call<T>(db: SupabaseClient, name: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await db.rpc(name, args);
  if (error) throw fromDatabase(error);
  return data as T;
}

export async function read<T>(query: PromiseLike<Answer>): Promise<{ rows: T; count: number }> {
  const { data, error, count } = await query;
  if (error) throw fromDatabase(error);
  return { rows: data as T, count: count ?? 0 };
}

/** Supabase returns at most 1,000 rows at a time by default. This keeps asking until it has them all. */
export async function readAll<T>(page: (from: number, to: number) => PromiseLike<Answer>): Promise<T[]> {
  const all: T[] = [];
  for (;;) {
    const { rows, count } = await read<T[]>(page(all.length, all.length + 999));
    all.push(...rows);
    if (!rows.length || all.length >= count) return all;
  }
}

/** One page, for lists that are asked for in pages. */
export async function readPage<T>(query: (from: number, to: number) => PromiseLike<Answer>, page: number, pageSize: number): Promise<{ rows: T[]; pagination: Pagination }> {
  const from = (page - 1) * pageSize;
  const answer = await query(from, from + pageSize - 1);
  // 416: the page is past the end. That is an empty page and not a mistake, but the total has to be asked for again.
  const { rows, count } = answer.status === 416 ? { rows: [], count: (await read<T[]>(query(0, 0))).count } : await read<T[]>(Promise.resolve(answer));
  return { rows, pagination: { page, pageSize, total: count, totalPages: Math.ceil(count / pageSize) } };
}
