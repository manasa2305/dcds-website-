import { z } from "zod";
import { email, text, uuid } from "./common";

const password = z.string().min(8, "Enter a password of 8 characters or more.").max(72, "Keep this under 72 characters.");

export const staffInput = z.object({
  name: text("a name"),
  email: email.transform((value) => value.toLowerCase()),
  role: z.enum(["ADMIN", "STAFF"]),
  assignedEventIds: z.array(uuid).max(500),
  /** Among the assigned events, the ones they may write announcements for. Left out: unchanged. */
  announcementEventIds: z.array(uuid).max(500).optional(),
  /** Optional. Without one the account exists but can't sign in until a password is set. */
  password: password.optional(),
});
export type StaffBody = z.output<typeof staffInput>;
