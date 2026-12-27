import { z } from "zod";
import { longText, text, uuid, whole } from "./common";

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Enter a time as HH:mm.");

const fields = z.object({
  name: text("a name for the event"),
  description: longText(600),
  date: z.iso.date("Enter a date as YYYY-MM-DD."),
  /** Null, or the same as the first, for one day. */
  endDate: z.iso.date("Enter a date as YYYY-MM-DD.").nullable().optional(),
  startTime: clock,
  endTime: clock,
  eveningFrom: clock.optional(),
  venue: text("the venue"),
  capacity: whole(1),
  /** AUTO follows the date and times. Screens say LIVE and the database says ACTIVE. Both are accepted. */
  status: z.enum(["AUTO", "DRAFT", "UPCOMING", "LIVE", "ACTIVE", "COMPLETED", "CANCELLED"]).transform((status) => (status === "LIVE" ? "ACTIVE" : status)),
});

export const eventCreate = fields
  .extend({ description: fields.shape.description.default(""), status: fields.shape.status.default("AUTO") })
  .refine((event) => event.endTime > event.startTime, { path: ["endTime"], message: "The end must be after the start." })
  .refine((event) => !event.endDate || event.endDate >= event.date, { path: ["endDate"], message: "The last day can't be before the first." });
/** The database compares the times, because only one of them may be sent. */
export const eventUpdate = fields.partial();

export const statsQuery = z.object({ eventId: uuid.optional() });
