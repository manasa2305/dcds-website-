import { z } from "zod";
import { email, optional, pageQuery, phone, text } from "./common";

/** One person, from a form or a CSV row. Only the name and registration number are required. */
export const participantCreate = z.object({
  name: text("the participant's name"),
  registrationNumber: text("a registration number", 40),
  email: optional(email),
  phone: optional(phone),
  college: optional(text("the college")),
  department: optional(text("the department")),
  year: optional(text("the year", 20)),
  /** People of one event with the same team name are a team. Only used when adding someone. */
  teamName: optional(text("the team name", 80)),
});
export const participantUpdate = participantCreate.omit({ teamName: true }).partial().extend({ registrationStatus: z.enum(["CONFIRMED", "CANCELLED"]).optional() });

export const MAX_IMPORT = 5000;
/** Rows are checked one at a time, so that a bad one is reported and not the end of the import. */
export const participantImport = z.object({
  participants: z.array(z.unknown()).min(1, "The list is empty.").max(MAX_IMPORT, `The list has more than ${MAX_IMPORT} rows. Split it up.`),
});

export const participantQuery = z.object({
  search: z.string().trim().max(100).optional(),
  attendance: z.enum(["PRESENT", "ABSENT"]).optional(),
  registrationStatus: z.enum(["PENDING", "CONFIRMED", "CANCELLED", "ALL"]).default("CONFIRMED"),
  /** Without either of these the whole list comes back. */
  page: pageQuery.shape.page.unwrap().optional(),
  pageSize: pageQuery.shape.pageSize.unwrap().optional(),
});
export type ParticipantQuery = z.output<typeof participantQuery>;
