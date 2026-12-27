import { z } from "zod";

export const chatMessageSchema = z.object({ role: z.enum(["user", "assistant"]), text: z.string() });
export type ChatMessage = z.infer<typeof chatMessageSchema>;
/** `sources` names what was looked up for this answer. Empty when nothing was. */
export const assistantAnswerSchema = z.object({ text: z.string(), sources: z.array(z.string()) });
export type AssistantAnswer = z.infer<typeof assistantAnswerSchema>;
export const assistantSetupSchema = z.object({ ready: z.boolean() });
/** How much of a conversation goes along with a question. */
export const CHAT_MEMORY = 12;
export const QUESTION_MAX = 1000;
