import { z } from "zod";
import { email, text, uuid } from "./common";

export const accountRow = z.object({ name: text("the participant's name"), email, registrationNumber: text("a registration number", 40) });
export const MAX_CHECK = 5000;
/** Making an account takes a moment each, so a long list comes in parts and no request runs out of time. */
export const MAX_CREATE = 25;
/** Rows are checked one at a time, so that a bad one is reported and doesn't stop the others. */
export const provisionInput = z
  .object({
    rows: z.array(z.unknown()).min(1, "The list is empty.").max(MAX_CHECK, `The list has more than ${MAX_CHECK} rows. Split it up.`),
    /** Only says what would happen. */
    check: z.boolean().default(false),
    /** Also replaces the temporary password of people who haven't logged in yet. */
    renew: z.boolean().default(false),
    /** Makes accounts without a password, for people who will get an invitation. */
    invite: z.boolean().default(false),
  })
  .refine((input) => !(input.renew && input.invite), { path: ["renew"], message: "Choose either invitations or new temporary passwords." })
  .refine((input) => input.check || input.rows.length <= MAX_CREATE, { path: ["rows"], message: `Keep this to ${MAX_CREATE} rows at a time.` });

export const invitationInput = z.object({
  participantIds: z.array(uuid).min(1, "Choose at least one person.").max(2000, "Keep this to 2,000 people at a time."),
  /** Also to people it was already sent to. */
  again: z.boolean().default(false),
});
