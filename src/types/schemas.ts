import { z } from "zod";

/**
 * The data shapes shared by the frontend, the API and the CSV work.
 *
 * TypeScript types are derived from these schemas (see index.ts), and live
 * responses are checked against them, so a mismatch with the backend shows up as a
 * named field instead of a blank screen. Agree changes here with Person 2 and 3.
 */

const id = z.string().min(1);
const count = z.number().int().nonnegative();
/** An instant, e.g. "2027-01-20T14:00:00+05:30" or "...Z". */
const instant = z.iso.datetime({ offset: true });
/** A calendar day in India, e.g. "2027-01-20". */
const day = z.iso.date();
/** A clock time in India, e.g. "14:00". */
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const roleSchema = z.enum(["ADMIN", "STAFF"]);

export const sessionUserSchema = z.object({
  id,
  name: z.string(),
  email: z.string(),
  role: roleSchema,
  /** Events a STAFF user may open. Ignored for ADMIN, who can open all. */
  assignedEventIds: z.array(id),
});

export const eventStatusSchema = z.enum(["DRAFT", "UPCOMING", "LIVE", "COMPLETED", "CANCELLED"]);
/** What an organiser may choose. AUTO leaves it to the date and times. */
export const statusChoiceSchema = z.enum(["AUTO", ...eventStatusSchema.options]);

export const eventSchema = z.object({
  id,
  name: z.string(),
  description: z.string(),
  date: day,
  /** Null when it takes one day. */
  endDate: day.nullable(),
  startTime: clock,
  endTime: clock,
  /** At an event of several days, when evening attendance begins. */
  eveningFrom: clock,
  venue: z.string(),
  capacity: count,
  /** As it is at this moment. */
  status: eventStatusSchema,
  /** Whether that follows the date and times, or was chosen by hand. */
  autoStatus: z.boolean(),
  registeredCount: count,
  presentCount: count,
});

export const attendanceMethodSchema = z.enum(["MANUAL", "QR"]);

export const attendanceSchema = z.object({
  checkedInAt: instant,
  method: attendanceMethodSchema,
  /** Name of the organiser who recorded it. */
  checkedInBy: z.string(),
});

/**
 * Which attendance: an event of one day has one, day 1 and MORNING whatever the time. A longer
 * one has a morning and an evening on each day. Days are counted, so moving an event keeps them.
 */
export const sessionSchema = z.object({ day: z.number().int().positive(), slot: z.enum(["MORNING", "EVENING"]) });
export const checkInSchema = attendanceSchema.extend(sessionSchema.shape);

export const participantSchema = z.object({
  id,
  eventId: id,
  /** Short number printed on the pass, unique within the event. */
  code: z.string(),
  name: z.string(),
  registrationNumber: z.string(),
  email: z.string(),
  phone: z.string(),
  college: z.string(),
  /** The first check-in. Null until there is one. */
  attendance: attendanceSchema.nullable(),
  /** All of them, in the order of the event. */
  checkIns: z.array(checkInSchema),
  /** What they entered when registering in the portal: team, answers and so on. */
  details: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
});

export const attendanceRecordSchema = checkInSchema.extend({
  id,
  participantId: id,
  participantName: z.string(),
  participantCode: z.string(),
});

/** Why a scanned pass doesn't count. */
const invalidPass = z.object({ outcome: z.literal("INVALID"), reason: z.enum(["UNKNOWN_CODE", "WRONG_EVENT", "EXPIRED_CODE"]) });

/** Not finding a person is an ordinary outcome at a door, so it is a result and not an HTTP error. */
export const checkInResultSchema = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("CHECKED_IN"), session: sessionSchema, participant: participantSchema }),
  z.object({ outcome: z.literal("ALREADY_CHECKED_IN"), session: sessionSchema, participant: participantSchema }),
  invalidPass,
]);

export const goodieSchema = z.object({
  id,
  eventId: id,
  name: z.string(),
  description: z.string(),
  /** What was entered when the item was created. */
  initialStock: count,
  /** Everything ever received: the initial stock plus later additions. */
  totalStock: count,
  distributed: count,
  /** On hand now. Always totalStock - distributed, worked out by the backend. */
  remaining: count,
  maxPerParticipant: z.number().int().positive(),
  /** At or below this many left, the item is shown as low. */
  lowStockAt: count,
  /** False when only admins may hand the item out. */
  staffCanIssue: z.boolean(),
});

export const distributionSchema = z.object({
  id,
  eventId: id,
  participantId: id,
  participantName: z.string(),
  participantCode: z.string(),
  goodieId: id,
  goodieName: z.string(),
  quantity: z.number().int().positive(),
  issuedBy: z.string(),
  issuedAt: instant,
});

/** What came of scanning a pass for an item. `present` is false when they were never checked in. */
export const goodieScanResultSchema = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("ISSUED"), distribution: distributionSchema, present: z.boolean() }),
  invalidPass,
]);

export const activitySchema = z.object({ id, at: instant, text: z.string(), by: z.string() });

export const dashboardStatsSchema = z.object({
  eventId: id,
  totalParticipants: count,
  present: count,
  absent: count,
  totalStock: count,
  distributed: count,
  remaining: count,
  /** Check-ins in each interval, oldest first. The chart adds them up. */
  checkInsOverTime: z.array(z.object({ at: instant, count })),
  goodies: z.array(z.object({ goodieId: id, name: z.string(), distributed: count, remaining: count })),
  recentCheckIns: z.array(attendanceRecordSchema),
  recentDistributions: z.array(distributionSchema),
  activity: z.array(activitySchema),
});

export const reportSchema = z.object({
  eventId: id,
  totals: z.object({
    totalParticipants: count,
    present: count,
    absent: count,
    goodiesIssued: count,
    remainingInventory: count,
  }),
  /** One row for each participant who matches the filters. */
  rows: z.array(
    z.object({
      participantId: id,
      participantCode: z.string(),
      participantName: z.string(),
      registrationNumber: z.string(),
      college: z.string(),
      present: z.boolean(),
      checkedInAt: instant.nullable(),
      checkIns: z.array(checkInSchema),
      goodies: z.array(z.object({ goodieId: id, name: z.string(), quantity: count })),
      totalQuantity: count,
    }),
  ),
});

export const staffMemberSchema = z.object({
  id,
  name: z.string(),
  email: z.string(),
  role: roleSchema,
  assignedEventIds: z.array(id),
  /** Of those, the ones they may write announcements for. */
  announcementEventIds: z.array(id).optional(),
});

export const importResultSchema = z.object({
  imported: count,
  /** Rows left out because that registration number is already in the event. */
  skipped: z.array(z.object({ registrationNumber: z.string(), reason: z.string() })),
});
