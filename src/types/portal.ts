import { z } from "zod";

/** The participant portal's data, for both sides: the server builds its answers with these and the pages check them. */

const id = z.string().min(1);
const count = z.number().int().nonnegative();
const instant = z.iso.datetime({ offset: true });
const maybe = <S extends z.ZodType>(schema: S) => schema.nullable();
const words = maybe(z.string());

export const eventStatuses = ["UPCOMING", "REGISTRATION_OPEN", "REGISTRATION_CLOSED", "PAYMENT_VERIFICATION", "BRIEFING", "LIVE", "PAUSED", "COMPLETED", "CANCELLED"] as const;
/** What an organiser may choose. AUTO follows the event's times and the registration dates. */
export const portalStatusChoices = ["AUTO", ...eventStatuses] as const;
export const paymentStatuses = ["NOT_REQUIRED", "PENDING", "APPROVED", "REJECTED"] as const;
export const submissionStatuses = ["PENDING", "APPROVED", "REJECTED", "SUPERSEDED"] as const;
export const categories = ["GENERAL", "IMPORTANT", "REGISTRATION", "PAYMENT", "CTF_UPDATE", "CHALLENGE_UPDATE", "SCHEDULE", "VENUE", "RESULTS", "EMERGENCY"] as const;
export const priorities = ["NORMAL", "HIGH", "URGENT"] as const;
export const visibilities = ["PUBLIC", "EVENT", "REGISTERED", "INTERNAL"] as const;
export const milestoneTypes = [
  "REGISTRATION_OPENS", "REGISTRATION_CLOSES", "PAYMENT_DEADLINE", "TEAM_CONFIRMATION", "RULES_RELEASE", "BRIEFING",
  "CTF_START", "CHALLENGE_RELEASE", "SUBMISSION_DEADLINE", "RESULTS", "PRIZES", "OTHER",
] as const;
export const milestoneStates = ["AUTO", "UPCOMING", "CURRENT", "COMPLETED"] as const;
export const sessionCategories = ["CHECK_IN", "CEREMONY", "BRIEFING", "CHALLENGE", "SESSION", "WORKSHOP", "BREAK", "DEADLINE", "OTHER"] as const;
export const resourceTypes = ["PLATFORM", "COMMUNITY", "HANDBOOK", "INSTRUCTIONS", "PREPARATION", "DOCUMENT", "LINK"] as const;
export const resourceVisibilities = ["PUBLIC", "REGISTERED", "CONFIRMED"] as const;
export const fieldTypes = ["TEXT", "LONG_TEXT", "NUMBER", "URL", "SELECT", "CHECKBOX"] as const;

export const profileSchema = z.object({
  id, name: z.string(), email: z.string(), phone: z.string(), college: z.string(), department: z.string(), year: z.string(), studentNumber: z.string(),
  createdAt: instant,
});

export const linkSchema = z.object({ label: z.string(), url: z.string() });
/** A question an event asks when registering. */
export const fieldSchema = z.object({
  key: z.string(), label: z.string(), type: z.enum(fieldTypes), required: z.boolean(), options: z.array(z.string()), help: z.string(),
});

export const portalEventSchema = z.object({
  id, name: z.string(), description: z.string(), eventDate: z.iso.date(), endDate: maybe(z.iso.date()), startTime: z.string(), endTime: z.string(), venue: z.string(),
  currentStatus: z.enum(eventStatuses),
  /** Whether someone could register at this moment. */
  registrationState: z.enum(["OPEN", "NOT_OPEN", "CLOSED", "FULL"]),
  bannerUrl: words, objectives: words, eligibility: words, eventFormat: words, organisingTeam: words, links: z.array(linkSchema),
  registrationOpensAt: maybe(instant), registrationClosesAt: maybe(instant),
  registrationFee: z.number(), paymentMethod: words, paymentUpiId: words, paymentInstructions: words, paymentDeadline: maybe(instant),
  requireStudentNumber: z.boolean(), teamMin: count, teamMax: count, registrationFields: z.array(fieldSchema),
});

/** An event as anyone sees it, without an account. How to pay is for those registered. */
export const publicEventSchema = portalEventSchema.omit({ paymentMethod: true, paymentUpiId: true, paymentInstructions: true, paymentDeadline: true, requireStudentNumber: true, registrationFields: true });

export const registrationDataSchema = z.object({
  name: words.optional(), email: words.optional(), phone: words.optional(), college: words.optional(), department: words.optional(), year: words.optional(), studentNumber: words.optional(),
  teamName: words.optional(), teamMembers: z.array(z.object({ name: z.string(), email: words })).optional(),
  answers: z.array(z.object({ key: z.string(), label: z.string(), value: z.string() })).optional(),
});

export const registrationSchema = z.object({
  id, eventId: id, code: z.string(), registrationNumber: z.string(),
  registrationStatus: z.enum(["PENDING", "CONFIRMED", "CANCELLED"]), paymentStatus: z.enum(paymentStatuses), amountDue: z.number(),
  registrationData: registrationDataSchema, submittedAt: maybe(instant), approvedAt: maybe(instant), createdAt: instant,
  /** Once the registration is confirmed and nothing is left to pay. The code itself is asked for apart, because it keeps changing. */
  ticketReady: z.boolean(), fullName: z.string(),
  /** The first time. `checkIns` has each morning and evening of a longer event. */
  checkedInAt: maybe(instant), checkIns: z.array(z.object({ day: count, slot: z.enum(["MORNING", "EVENING"]), checkedInAt: instant })),
  /** Names of the others whom the organisers put in the same team. */
  teamMates: z.array(z.string()),
});

/** Good for `validForMs`, but there is a new one after `refreshInMs`. Both count from the answer, because a phone's clock may be wrong. */
export const passSchema = z.object({ code: z.string(), refreshInMs: count, validForMs: count });

export const submissionSchema = z.object({
  id, amount: z.number(), paymentReference: words, receiptName: z.string(), receiptType: z.string(), receiptSize: count,
  status: z.enum(submissionStatuses), rejectionReason: words, uploadedAt: instant, reviewedAt: maybe(instant),
});
export const paymentSchema = z.object({
  registration: registrationSchema,
  /** Every receipt ever sent, newest first. */
  submissions: z.array(submissionSchema),
  canUpload: z.boolean(),
  /** Why nothing can be uploaded, when that is so. */
  reason: words,
});

export const milestoneSchema = z.object({
  id, title: z.string(), description: words, milestoneType: z.enum(milestoneTypes), startAt: instant, endAt: maybe(instant),
  /** Worked out from the dates unless an organiser has set it. */
  state: z.enum(["UPCOMING", "CURRENT", "COMPLETED"]),
});
export const milestonesSchema = z.object({ milestones: z.array(milestoneSchema), completed: count, total: count });
export const scheduleEntrySchema = z.object({
  id, title: z.string(), description: words, startAt: instant, endAt: maybe(instant), venue: words, category: z.enum(sessionCategories), notes: words,
});
export const resourceSchema = z.object({ id, title: z.string(), description: words, resourceType: z.enum(resourceTypes), resourceUrl: z.string() });
export const ruleSchema = z.object({ id, title: z.string(), content: z.string(), version: count, updatedAt: instant });

export const announcementSchema = z.object({
  id, eventId: words, eventName: words, title: z.string(), content: z.string(), category: z.enum(categories), priority: z.enum(priorities), publishedAt: instant, isRead: z.boolean(),
});
export const publicAnnouncementSchema = announcementSchema.omit({ eventId: true, eventName: true, isRead: true });
export const publicEventsSchema = z.object({ events: z.array(publicEventSchema), announcements: z.array(publicAnnouncementSchema) });
export const publicEventPageSchema = z.object({
  event: publicEventSchema, milestones: z.array(milestoneSchema), schedule: z.array(scheduleEntrySchema), rules: z.array(ruleSchema), resources: z.array(resourceSchema),
  announcements: z.array(publicAnnouncementSchema),
});
export const notificationSchema = z.object({
  id, eventId: words, eventName: words, title: z.string(), message: z.string(), type: z.enum(["REGISTRATION", "PAYMENT", "ANNOUNCEMENT", "SCHEDULE", "EVENT_STATUS", "CTF_UPDATE", "REMINDER", "SUPPORT"]),
  relatedUrl: words, isRead: z.boolean(), createdAt: instant,
});
export const notificationsSchema = z.object({ notifications: z.array(notificationSchema), unread: count });

export const myEventSchema = z.object({
  event: portalEventSchema, registration: registrationSchema,
  /** The latest receipt, if one was sent. */
  receipt: maybe(submissionSchema),
  progress: z.object({ completed: count, total: count }),
});
export const dashboardSchema = z.object({
  events: z.array(myEventSchema), announcements: z.array(announcementSchema),
  upcoming: z.array(z.object({ id, eventId: id, eventName: z.string(), title: z.string(), at: instant, kind: z.enum(["DEADLINE", "MILESTONE", "SESSION"]) })),
});

/* For organisers */

export const portalSettingsSchema = portalEventSchema
  .omit({ id: true, name: true, description: true, eventDate: true, endDate: true, startTime: true, endTime: true, venue: true, currentStatus: true, registrationState: true })
  .extend({ isPublished: z.boolean(), portalStatus: z.enum(portalStatusChoices) });

export const opsPaymentSchema = submissionSchema.extend({
  registrationId: id, eventId: id, eventName: z.string(), registrationNumber: z.string(), registrationStatus: z.string(), registrationData: registrationDataSchema,
  fullName: z.string(), email: words, phone: words, reviewedByName: words,
});
export const opsPaymentsSchema = z.object({
  payments: z.array(opsPaymentSchema),
  /** Registered for a paid event, but no receipt has come. They hold a place. */
  awaiting: z.array(z.object({ registrationId: id, eventId: id, eventName: z.string(), registrationNumber: z.string(), fullName: z.string(), email: words, phone: words, amountDue: z.number(), createdAt: instant })),
  totals: z.object({ total: count, pending: count, approved: count, rejected: count }),
  byEvent: z.array(z.object({ eventId: id, eventName: z.string(), pending: count, approved: count, rejected: count, awaiting: count, amountApproved: z.number() })),
});
export const opsPaymentDetailSchema = z.object({ payment: opsPaymentSchema, history: z.array(submissionSchema), receiptUrl: z.string() });

export const opsAnnouncementSchema = announcementSchema.omit({ isRead: true, publishedAt: true }).extend({
  publishedAt: maybe(instant), visibility: z.enum(visibilities), status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]), createdByName: words, createdAt: instant, updatedAt: instant,
});
export const opsAnnouncementsSchema = z.object({
  announcements: z.array(opsAnnouncementSchema),
  /** Events the caller may write about. */
  writable: z.array(z.object({ id, name: z.string() })),
});

const managed = { displayOrder: count, isPublished: z.boolean() };
export const contentSchemas = {
  milestones: milestoneSchema.omit({ state: true }).extend({ status: z.enum(milestoneStates), ...managed }),
  schedule: scheduleEntrySchema.extend(managed),
  resources: resourceSchema.extend({ visibility: z.enum(resourceVisibilities), ...managed }),
  rules: ruleSchema.extend(managed),
};
export const contentKinds = ["milestones", "schedule", "resources", "rules"] as const;
export type ContentKind = (typeof contentKinds)[number];
export type ContentItem<K extends ContentKind = ContentKind> = z.infer<(typeof contentSchemas)[K]>;

export type Profile = z.infer<typeof profileSchema>;
export type PortalEvent = z.infer<typeof portalEventSchema>;
export type PublicEvent = z.infer<typeof publicEventSchema>;
export type PublicEvents = z.infer<typeof publicEventsSchema>;
export type PublicEventPage = z.infer<typeof publicEventPageSchema>;
export type PublicAnnouncement = z.infer<typeof publicAnnouncementSchema>;
export type PortalEventStatus = PortalEvent["currentStatus"];
export type RegistrationField = z.infer<typeof fieldSchema>;
export type Pass = z.infer<typeof passSchema>;
export type Registration = z.infer<typeof registrationSchema>;
export type Submission = z.infer<typeof submissionSchema>;
export type Payment = z.infer<typeof paymentSchema>;
export type Milestone = z.infer<typeof milestoneSchema>;
export type ScheduleEntry = z.infer<typeof scheduleEntrySchema>;
export type Resource = z.infer<typeof resourceSchema>;
export type Rule = z.infer<typeof ruleSchema>;
export type Announcement = z.infer<typeof announcementSchema>;
export type Notification = z.infer<typeof notificationSchema>;
export type MyEvent = z.infer<typeof myEventSchema>;
export type PortalDashboard = z.infer<typeof dashboardSchema>;
export type PortalSettings = z.infer<typeof portalSettingsSchema>;
export type OpsPayment = z.infer<typeof opsPaymentSchema>;
export type OpsPayments = z.infer<typeof opsPaymentsSchema>;
export type OpsAnnouncement = z.infer<typeof opsAnnouncementSchema>;

// Participants' accounts, for admins ------------------------------------------------------

/** What identifies someone in an uploaded list. */
export type AccountRow = { name: string; email: string; registrationNumber: string };
/** READY is the answer to a check. LINKED is an old account of theirs, which keeps its password. */
export const accountOutcomes = ["READY", "CREATED", "RENEWED", "LINKED", "DUPLICATE", "FAILED"] as const;
export const accountResultSchema = z.object({
  name: z.string(), email: z.string(), registrationNumber: z.string(), outcome: z.enum(accountOutcomes), message: z.string(),
  /** Only in the answer that made it. It is stored nowhere. */
  temporaryPassword: z.string().optional(),
});
export type AccountResult = z.infer<typeof accountResultSchema>;
export const participantAccountSchema = z.object({
  participantId: z.string(), name: z.string(), email: z.string(), status: z.enum(["NONE", "TEMPORARY", "ACTIVE"]),
  registrations: z.array(z.object({ eventId: z.string(), eventName: z.string(), registrationNumber: z.string() })),
  /** Null when none was asked for. */
  invitation: z.object({ status: z.enum(["PENDING", "SENT", "FAILED", "ACCEPTED"]), message: z.string().nullable(), sentAt: z.string().nullable() }).nullable(),
});
/** `testing`: only the server's test addresses are sent to. */
export const invitationSetupSchema = z.object({ ready: z.boolean(), testing: z.boolean() });
export type InvitationSetup = z.infer<typeof invitationSetupSchema>;
/** `problem` says why sending stopped with people still waiting. */
export const sendReportSchema = z.object({ sent: count, failed: count, waiting: count, problem: z.string().nullable() });
export type SendReport = z.infer<typeof sendReportSchema>;
export type ParticipantAccount = z.infer<typeof participantAccountSchema>;
