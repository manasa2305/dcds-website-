import { z } from "zod";

export const chatMessageSchema = z.object({ role: z.enum(["user", "assistant"]), text: z.string() });
export type ChatMessage = z.infer<typeof chatMessageSchema>;
/** Records to show under an answer. The first column names the row. The AI service never sees one. */
export const assistantListSchema = z.object({ title: z.string(), columns: z.array(z.string()), rows: z.array(z.array(z.string())) });
export type AssistantList = z.infer<typeof assistantListSchema>;
/** `sources` names what was looked up for this answer. Empty when nothing was. */
export const assistantAnswerSchema = z.object({ text: z.string(), sources: z.array(z.string()), lists: z.array(assistantListSchema) });
export type AssistantAnswer = z.infer<typeof assistantAnswerSchema>;
export const assistantSetupSchema = z.object({ ready: z.boolean() });
/** How much of a conversation goes along with a question. */
export const CHAT_MEMORY = 12;
export const QUESTION_MAX = 1000;
