import { z } from "zod";
import { pageQuery, uuid } from "./common";

export const reportQuery = z.object({
  date: z.iso.date("Enter a date as YYYY-MM-DD.").optional(),
  goodieId: uuid.optional(),
  attendance: z.enum(["PRESENT", "ABSENT"]).optional(),
});
export const auditQuery = pageQuery.extend({ eventId: uuid.optional() });
