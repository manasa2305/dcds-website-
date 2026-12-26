import { z } from "zod";
import { uuid } from "./common";

/** The screens say participantId and the brief says registrationId. Both name the registration. */
export const registrationRef = z.object({ registrationId: uuid.optional(), participantId: uuid.optional() });
const hasRegistration = (body: z.output<typeof registrationRef>) => Boolean(body.registrationId ?? body.participantId);
const missing = { path: ["registrationId"], message: "Enter the registration to use." };

export const checkIn = registrationRef
  .extend({ method: z.literal("MANUAL").optional() })
  .refine(hasRegistration, missing)
  .transform((body) => (body.registrationId ?? body.participantId) as string);

/** Any text may be on a scanned code, so nothing is refused here for looking wrong. */
export const scan = z
  .object({ qrToken: z.string().optional(), token: z.string().optional() })
  .refine((body) => body.qrToken ?? body.token, { path: ["qrToken"], message: "Enter the scanned text." })
  .transform((body) => ((body.qrToken ?? body.token) as string).trim().slice(0, 500).replaceAll("\u0000", ""));

export { hasRegistration, missing };
