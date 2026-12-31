import { z } from "zod";
import { sessionSchema } from "@/types/schemas";
import { uuid } from "./common";

/** The screens say participantId and the brief says registrationId. Both name the registration. */
export const registrationRef = z.object({ registrationId: uuid.optional(), participantId: uuid.optional() });
const hasRegistration = (body: z.output<typeof registrationRef>) => Boolean(body.registrationId ?? body.participantId);
const missing = { path: ["registrationId"], message: "Enter the registration to use." };

export const checkIn = registrationRef
  .extend({ method: z.literal("MANUAL").optional(), session: sessionSchema.optional() })
  .refine(hasRegistration, missing)
  .transform((body) => ({ registrationId: (body.registrationId ?? body.participantId) as string, session: body.session }));

/** Any text may be on a scanned code, so nothing is refused here for looking wrong. */
const clean = (text: string) => text.trim().slice(0, 500).replaceAll("\u0000", "");
export const tokenText = z.string("Enter the scanned text.").transform(clean);
export const scan = z
  .object({ qrToken: z.string().optional(), token: z.string().optional(), session: sessionSchema.optional() })
  .refine((body) => body.qrToken ?? body.token, { path: ["qrToken"], message: "Enter the scanned text." })
  .transform((body) => ({ token: clean((body.qrToken ?? body.token) as string), session: body.session }));

export { hasRegistration, missing };
