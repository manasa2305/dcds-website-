import { z } from "zod";
import { longText, text, uuid, whole } from "./common";

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time as HH:mm.");

const fields = z.object({
  name: text("a name for the event"),
  description: longText(600),
  date: z.iso.date("Enter a date as YYYY-MM-DD."),
  startTime: clock,
  endTime: clock,
  venue: text("the venue"),
  capacity: whole(1),
  /** Screens say LIVE and the database says ACTIVE. Both are accepted. */
  status: z.enum(["DRAFT", "UPCOMING", "LIVE", "ACTIVE", "COMPLETED", "CANCELLED"]).transform((status) => (status === "LIVE" ? "ACTIVE" : status)),
});

export const eventCreate = fields
  .extend({ description: fields.shape.description.default(""), status: fields.shape.status.default("UPCOMING") })
  .refine((event) => event.endTime > event.startTime, { path: ["endTime"], message: "The end must be after the start." });
/** The database compares the times, because only one of them may be sent. */
export const eventUpdate = fields.partial();

export const statsQuery = z.object({ eventId: uuid.optional() });
