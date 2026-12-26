import { z } from "zod";

/** Control characters have no place in a name and Postgres refuses some of them. */
const clean = z.string().transform((value) => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim());

export const text = (label: string, max = 120) => clean.pipe(z.string().min(1, `Enter ${label}.`).max(max, `Keep this under ${max} characters.`));
export const longText = (max: number) => clean.pipe(z.string().max(max, `Keep this under ${max} characters.`));
/** Missing stays missing, and an empty value becomes null. */
export const optional = <S extends z.ZodType>(schema: S) => z.preprocess((value) => (typeof value === "string" && !value.trim() ? null : value), schema.nullish());

export const email = clean.pipe(z.email("Enter a valid email address."));
export const phone = clean.pipe(z.string().regex(/^\+?[0-9 -]{7,16}$/, "Enter a valid phone number."));
export const uuid = z.guid().transform((value) => value.toLowerCase());
export const whole = (min: number, max = 1_000_000) => z.number().int("Enter a whole number.").min(min, `Enter ${min} or more.`).max(max, `Enter ${max} or less.`);

export const pageQuery = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(200).default(50) });
