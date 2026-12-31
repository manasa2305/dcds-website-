import { z } from "zod";
import { hasRegistration, missing, registrationRef, tokenText } from "./attendance";
import { longText, optional, text, uuid, whole } from "./common";

const settings = z.object({
  name: text("a name for the item", 60),
  description: longText(200),
  maxPerParticipant: whole(1),
  lowStockAt: whole(0),
  staffCanIssue: z.boolean(),
});
export const goodieCreate = settings.extend({
  description: settings.shape.description.default(""),
  initialStock: whole(0),
  maxPerParticipant: settings.shape.maxPerParticipant.default(1),
  lowStockAt: settings.shape.lowStockAt.default(0),
  staffCanIssue: settings.shape.staffCanIssue.default(true),
});
export const goodieUpdate = settings.partial();

/** Positive for a delivery, negative for a correction. */
export const stockChange = z.object({ quantity: whole(-1_000_000).refine((n) => n !== 0, "Enter a quantity other than 0."), reason: optional(longText(200)) });

export const goodieIssue = registrationRef
  .extend({ goodieId: uuid, quantity: whole(1).default(1), requestId: uuid.optional() })
  .refine(hasRegistration, missing)
  .transform(({ registrationId, participantId, ...rest }) => ({ ...rest, registrationId: (registrationId ?? participantId) as string }));

/** A pass held up to the camera, and the item it is for. Always one of it. */
export const goodieScan = z.object({ token: tokenText, goodieId: uuid, requestId: uuid.optional() });
