import "server-only";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { Problem, statusOf } from "./errors";

const json = (body: unknown, status: number) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export type Pagination = { page: number; pageSize: number; total: number; totalPages: number };

export const ok = (data: unknown, message = "Done.", extra: { status?: number; pagination?: Pagination } = {}) =>
  json({ success: true, data, message, ...(extra.pagination && { pagination: extra.pagination }) }, extra.status ?? 200);
export const created = (data: unknown, message: string) => ok(data, message, { status: 201 });

function failure(error: unknown, request: Request) {
  if (!(error instanceof Problem)) {
    console.error(`${request.method} ${new URL(request.url).pathname} failed:`, error);
    error = new Problem("INTERNAL_ERROR", "The server had a problem. Try again in a moment.");
  }
  const { code, message, fields } = error as Problem;
  return json({ success: false, error: { code, message, ...(fields && { fields }) } }, statusOf[code]);
}

/** Wraps a route handler: waits for its parameters and turns anything thrown into the agreed form. */
export const route =
  <P = Record<string, never>>(work: (request: NextRequest, params: P) => Promise<Response>) =>
  async (request: NextRequest, context: { params: Promise<P> }) => {
    try {
      return await work(request, await context.params);
    } catch (error) {
      return failure(error, request);
    }
  };

function check<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const fields = result.error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }));
  const first = fields[0];
  throw new Problem("VALIDATION_ERROR", first?.path && !/^(Enter|Choose|Keep|The) /.test(first.message) ? `${first.path}: ${first.message}` : (first?.message ?? "Invalid request."), fields);
}

export async function bodyOf<S extends z.ZodType>(request: Request, schema: S): Promise<z.output<S>> {
  let value: unknown;
  try {
    value = await request.json();
  } catch {
    throw new Problem("BAD_REQUEST", "The request body must be JSON.");
  }
  return check(schema, value);
}

export const queryOf = <S extends z.ZodType>(request: NextRequest, schema: S): z.output<S> => check(schema, Object.fromEntries(request.nextUrl.searchParams));

/** An ID that isn't a UUID can't belong to anything. */
export function idOf(value: string, what: string): string {
  if (!z.guid().safeParse(value).success) throw new Problem("NOT_FOUND", `This ${what} doesn't exist.`);
  return value.toLowerCase();
}
