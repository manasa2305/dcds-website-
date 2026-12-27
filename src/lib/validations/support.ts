import { z } from "zod";
import { supportFieldTypes, ticketPriorities, ticketStatuses, type SupportField } from "@/types/support";
import { email, longText, optional, text, uuid, whole } from "./common";

/** Used by the pages and by the server. The database applies the same rules once more. */
const message = text("a message", 5000);
export const ticketForm = z.object({
  subject: text("a subject").pipe(z.string().min(5, "Use 5 characters or more.")),
  description: text("a description", 5000).pipe(z.string().min(20, "Describe the problem in 20 characters or more.")),
  contactEmail: email.pipe(z.string().max(200, "Keep this under 200 characters.")),
});
export const ticketInput = ticketForm.extend({ requestId: uuid, categoryId: uuid, answers: z.record(z.string(), z.string().max(5000)).default({}) });

/** The rules of one question that an admin has set for a category. An empty answer to an optional one is fine. */
export function answerRule({ type, required, options, min, max }: SupportField): z.ZodType<string, string> {
  const long = type === "TEXT" || type === "LONG_TEXT";
  const most = long ? (max ?? (type === "LONG_TEXT" ? 5000 : 500)) : 500;
  return longText(most).superRefine((value, ctx) => {
    const wrong = (said: string) => ctx.addIssue({ code: "custom", message: said });
    if (!value) return required ? wrong(type === "SELECT" ? "Choose one of the options." : "Enter an answer.") : undefined;
    if (long && min !== null && value.length < min) wrong(`Use ${min} characters or more.`);
    if (type === "EMAIL" && !z.email().safeParse(value).success) wrong("Enter a valid email address.");
    if (type === "DATE" && !z.iso.date().safeParse(value).success) wrong("Choose a date.");
    if (type === "SELECT" && !options.includes(value)) wrong("Choose one of the options.");
    if (type === "NUMBER") {
      if (!/^-?\d{1,12}(\.\d{1,4})?$/.test(value)) wrong("Enter a number.");
      else if (min !== null && Number(value) < min) wrong(`Enter ${min} or more.`);
      else if (max !== null && Number(value) > max) wrong(`Enter ${max} or less.`);
    }
  });
}

export const replyInput = z.object({ requestId: uuid, message });
export const answerInput = replyInput.extend({ internal: z.boolean().default(false), status: z.enum(["IN_PROGRESS", "WAITING_FOR_USER", "RESOLVED"]).nullish() });
export const ticketChanges = z.object({ status: z.enum(ticketStatuses), priority: z.enum(ticketPriorities), assigneeId: uuid.nullable() }).partial()
  .refine((value) => Object.keys(value).length, "Enter something to change.");

const limit = z.number().min(-1e9).max(1e9).nullish();
export const categoryInput = z.object({
  name: text("a name", 60), description: longText(200).default(""), isActive: z.boolean(), displayOrder: z.number().int().min(0).max(999),
  fields: z.array(z.object({
    id: uuid.nullish(), label: text("the question", 80), type: z.enum(supportFieldTypes), required: z.boolean(), help: optional(longText(200)),
    options: z.array(text("an option", 80)).max(30, "Keep this to 30 options.").default([]), min: limit, max: limit,
  }).refine((f) => f.type !== "SELECT" || f.options.length > 0, { path: ["options"], message: "Enter at least one option." })
    .refine((f) => f.min == null || f.max == null || f.min <= f.max, { path: ["max"], message: "The most can't be less than the least." })).max(20, "Keep this to 20 questions."),
});
export const agentInput = z.object({ categoryIds: z.array(uuid).max(200) });
export const supportSettingsInput = z.object({ maxFileMb: whole(1, 4), maxFiles: whole(0, 10), autoCloseDays: whole(1, 90).nullable(), reopenDays: whole(0, 365), replyStatus: z.enum(["OPEN", "IN_PROGRESS"]) });
