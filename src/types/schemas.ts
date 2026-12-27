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

export const eventSchema = z.object({
  id,
  name: z.string(),
  description: z.string(),
  date: day,
  startTime: clock,
  endTime: clock,
  venue: z.string(),
  capacity: count,
  status: eventStatusSchema,
  registeredCount: count,
  presentCount: count,
});

export const attendanceMethodSchema = z.enum(["MANUAL", "QR", "OFFLINE_SYNC"]);

export const attendanceSchema = z.object({
  checkedInAt: instant,
  method: attendanceMethodSchema,
  /** Name of the organiser who recorded it. */
  checkedInBy: z.string(),
});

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
  /** Unguessable text held by the QR pass. The scanner sends it back unchanged. */
  qrToken: z.string(),
  /** Null until the participant is checked in. */
  attendance: attendanceSchema.nullable(),
  /** What they entered when registering in the portal: team, answers and so on. */
  details: z.array(z.object({ label: z.string(), value: z.string() })).optional(),
});

export const attendanceRecordSchema = attendanceSchema.extend({
  id,
  participantId: id,
  participantName: z.string(),
  participantCode: z.string(),
});

export const qrInvalidReasonSchema = z.enum(["UNKNOWN_CODE", "WRONG_EVENT", "TOKEN_EXPIRED", "TOKEN_REVOKED", "TOKEN_USED"]);

/** Not finding a person is an ordinary outcome at a door, so it is a result and not an HTTP error. */
export const checkInResultSchema = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("CHECKED_IN"), participant: participantSchema }),
  z.object({ outcome: z.literal("ALREADY_CHECKED_IN"), participant: participantSchema }),
  z.object({ outcome: z.literal("INVALID"), reason: qrInvalidReasonSchema }),
]);

export const rotatingQrTokenSchema = z.object({
  token: z.string().min(1),
  expiresAt: instant,
  ttlSeconds: z.number().int().positive(),
  registrationId: id,
  eventId: id,
});

export const offlineRosterEntrySchema = z.object({
  registrationId: id,
  code: z.string(),
  name: z.string(),
  staticTokenHash: z.string(),
  registrationStatus: z.string(),
  checkedInAt: instant.nullable(),
});

export const offlineSyncResultItemSchema = z.object({
  clientScanId: id,
  status: z.enum(["ACCEPTED", "DUPLICATE", "REJECTED", "NEEDS_REVIEW"]),
  message: z.string(),
  serverCheckedInAt: instant.nullable(),
  registrationId: id.nullable(),
  participantName: z.string().nullable(),
  participantCode: z.string().nullable(),
  replayed: z.boolean().optional(),
});

export const offlineSyncResponseSchema = z.object({
  results: z.array(offlineSyncResultItemSchema),
});

export const computedEventInsightsStatsSchema = z.object({
  eventId: id,
  eventName: z.string(),
  eventStatus: z.string(),
  capacity: count,
  registeredCount: count,
  checkedInCount: count,
  notCheckedInCount: count,
  remainingSpots: count,
  attendancePercentage: z.number().min(0).max(100),
  noShowCount: count,
  noShowPercentage: z.number().min(0).max(100),
  noShowNote: z.string(),
  peakCheckInPeriod: z.object({
    start: instant,
    end: instant,
    count,
  }).nullable(),
  checkInsByTimeBucket: z.array(z.object({ at: instant, count })),
});

export const eventInsightResponseSchema = z.object({
  eventId: id,
  question: z.string(),
  answer: z.string(),
  stats: computedEventInsightsStatsSchema,
  aiUsed: z.boolean(),
  fallbackReason: z.string().nullable(),
  source: z.literal("computed_stats"),
});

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
