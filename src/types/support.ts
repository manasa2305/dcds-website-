import { z } from "zod";

/** Support tickets, for both sides: the server builds its answers with these and the pages check them. */

const id = z.string().min(1);
const count = z.number().int().nonnegative();
const instant = z.iso.datetime({ offset: true });
const maybe = <S extends z.ZodType>(schema: S) => schema.nullable();
const words = maybe(z.string());

export const ticketStatuses = ["OPEN", "IN_PROGRESS", "WAITING_FOR_USER", "RESOLVED", "CLOSED"] as const;
export const ticketPriorities = ["LOW", "NORMAL", "HIGH", "URGENT"] as const;
export const supportFieldTypes = ["TEXT", "LONG_TEXT", "EMAIL", "NUMBER", "DATE", "SELECT"] as const;
/** What a file may be, with the endings a file chooser understands. */
export const SUPPORT_TYPES = { "image/jpeg": ".jpg,.jpeg", "image/png": ".png", "image/webp": ".webp", "application/pdf": ".pdf" } as const;

export const supportFieldSchema = z.object({
  id, label: z.string(), type: z.enum(supportFieldTypes), required: z.boolean(), help: words, options: z.array(z.string()), min: maybe(z.number()), max: maybe(z.number()),
});
export const supportCategorySchema = z.object({ id, name: z.string(), description: z.string(), isActive: z.boolean(), displayOrder: z.number().int(), fields: z.array(supportFieldSchema) });
export const supportSettingsSchema = z.object({ maxFileMb: count, maxFiles: count, autoCloseDays: maybe(count), reopenDays: count, replyStatus: z.enum(["OPEN", "IN_PROGRESS"]) });
/** What the pages for participants need to know before a ticket is written. */
export const supportHomeSchema = z.object({ categories: z.array(supportCategorySchema), maxFileMb: count, maxFiles: count });

export const ticketSchema = z.object({
  id, ticketNumber: z.string(), categoryId: id, categoryName: z.string(), subject: z.string(), status: z.enum(ticketStatuses), createdAt: instant, updatedAt: instant,
  /** Support has written since the participant last had the ticket open. */
  hasNewReply: z.boolean(),
});
const attachmentSchema = z.object({ id, messageId: words, originalFilename: z.string(), mimeType: z.string(), fileSize: count, createdAt: instant });
const messageSchema = z.object({ id, senderRole: z.enum(["USER", "SUPPORT"]), message: z.string(), createdAt: instant });
const activitySchema = z.object({ id, activityType: z.string(), oldValue: words, newValue: words, createdAt: instant });
const answers = z.array(z.object({ label: z.string(), value: z.string() }));

export const ticketDetailSchema = z.object({
  ticket: ticketSchema.extend({ description: z.string(), contactEmail: z.string(), /** Replying to a closed ticket opens it again, for as long as this is true. */ canReply: z.boolean() }),
  answers, messages: z.array(messageSchema), attachments: z.array(attachmentSchema), activity: z.array(activitySchema), maxFileMb: count, maxFiles: count,
});

/* For organisers */
export const opsTicketSchema = ticketSchema.omit({ hasNewReply: true }).extend({
  requesterName: z.string(), contactEmail: z.string(), priority: z.enum(ticketPriorities), assignedAgentId: words, assignedAgentName: words, lastMessageFrom: z.enum(["USER", "SUPPORT"]),
});
export const opsTicketsSchema = z.object({ tickets: z.array(opsTicketSchema), /** False for a staff member whom no admin has given a category yet. */ handles: z.boolean() });
export const opsTicketDetailSchema = z.object({
  ticket: opsTicketSchema.extend({ description: z.string() }), answers,
  messages: z.array(messageSchema.extend({ isInternalNote: z.boolean(), isMine: maybe(z.boolean()), senderName: words })),
  attachments: z.array(attachmentSchema), activity: z.array(activitySchema.extend({ actorName: words })), maxFileMb: count, maxFiles: count,
});
export const supportAgentSchema = z.object({ id, name: z.string(), email: z.string(), role: z.enum(["ADMIN", "STAFF"]), categoryIds: z.array(z.string()) });
export const supportMetricsSchema = z.object({
  total: count, open: count, inProgress: count, waiting: count, resolved: count, closed: count, unassigned: count, firstReplyHours: maybe(z.number()), resolutionHours: maybe(z.number()),
  byCategory: z.array(z.object({ name: z.string(), total: count, active: count })),
});
export const supportEmailsSchema = z.object({
  /** Whether this server can send email at all. */
  ready: z.boolean(),
  unsent: z.array(z.object({ id, ticketId: id, eventType: z.string(), recipient: z.string(), subject: z.string(), deliveryStatus: z.enum(["PENDING", "SENDING", "FAILED"]), attempts: count, errorMessage: words, createdAt: instant })),
});
export const sentSchema = z.object({ id });

export type SupportField = z.infer<typeof supportFieldSchema>;
export type SupportCategory = z.infer<typeof supportCategorySchema>;
export type SupportSettings = z.infer<typeof supportSettingsSchema>;
export type Ticket = z.infer<typeof ticketSchema>;
export type TicketStatus = Ticket["status"];
export type TicketDetail = z.infer<typeof ticketDetailSchema>;
export type OpsTicket = z.infer<typeof opsTicketSchema>;
export type OpsTicketDetail = z.infer<typeof opsTicketDetailSchema>;
export type SupportAgent = z.infer<typeof supportAgentSchema>;
export type SupportEmails = z.infer<typeof supportEmailsSchema>;
