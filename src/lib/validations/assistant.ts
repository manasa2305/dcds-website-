import { z } from "zod";
import { CHAT_MEMORY, QUESTION_MAX } from "@/types/assistant";
import { text, uuid } from "./common";

const said = z.discriminatedUnion("role", [
  z.object({ role: z.literal("user"), text: text("a question", QUESTION_MAX) }),
  z.object({ role: z.literal("assistant"), text: z.string().min(1).max(8000) }),
]);
export const assistantInput = z.object({
  /** The conversation so far, with the new question last. */
  messages: z.array(said).min(1, "Enter a question.").max(CHAT_MEMORY)
    .refine((list) => list[0]?.role === "user" && list.at(-1)?.role === "user", "A conversation starts and ends with a question."),
  /** The event chosen at the top of the page. */
  eventId: uuid.nullish(),
});
