import { z } from "zod";
import * as p from "@/types/portal";
import { email, longText, optional, phone, text, uuid } from "./common";

/** What the portal accepts. The forms use the same schemas, so a page and the server never disagree on a rule. */

/** An instant, or what a date and time field gives, which is a time in India. */
const when = z.preprocess(
  (value) => (typeof value === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) ? `${value}:00+05:30` : value),
  z.iso.datetime({ offset: true, message: "Choose a date and time." }),
);
/** A checkbox in a form sends "on", or nothing at all. */
const flag = z.preprocess((value) => (value === "on" ? true : value), z.boolean());
const secureUrl = z.string().trim().max(500, "Keep this under 500 characters.").regex(/^https:\/\/[^\s]+$/i, "Enter an address that starts with https://.");
const body = (label: string, max: number) => longText(max).pipe(z.string().min(1, `Enter ${label}.`));

export const password = z.string().min(8, "Use 8 characters or more.").max(72, "Keep this under 72 characters.")
  .refine((value) => /[A-Za-z]/.test(value) && /\d/.test(value), "Use at least one letter and one number.");
const same = { path: ["confirmPassword"], message: "The passwords don't match." };

const personal = {
  name: text("your full name"),
  phone,
  college: text("your college"),
  department: text("your department"),
  year: text("your year of study", 20),
  studentNumber: optional(text("your student number", 40)),
};

/** A role sent along is ignored: unknown fields are dropped here, and the database never reads one. */
export const signupInput = z.object({ ...personal, email: email.transform((value) => value.toLowerCase()), password, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, same);
export const profileUpdate = z.object(personal).partial();
export const newPasswordForm = z.object({ password, confirmPassword: z.string() }).refine((v) => v.password === v.confirmPassword, same);
export const changePasswordForm = z.object({ currentPassword: z.string().min(1, "Enter your current password."), password, confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, same);
export const forgotForm = z.object({ email });

/** The questions and team rules are the event's, so the database checks those. */
export const registrationInput = z.object({
  ...personal,
  teamName: optional(text("a team name", 80)),
  teamMembers: z.array(z.object({ name: text("every team member's name"), email: optional(email) })).max(20).default([]),
  answers: z.record(z.string().max(40), z.string().max(2000, "Keep this under 2000 characters.")).default({}),
});

export const RECEIPT_TYPES = { "image/jpeg": ["jpg", "jpeg"], "image/png": ["png"], "application/pdf": ["pdf"] } as const;
/** Some hosts refuse requests over 4.5 MB before our code sees them. */
export const RECEIPT_MAX = 4 * 1024 * 1024;
export const receiptReference = optional(text("the reference", 80));

export const rejectInput = z.object({ reason: body("a reason, so the participant knows what to fix", 500) });
export const paymentQuery = z.object({ eventId: uuid.optional(), status: z.enum(p.submissionStatuses).optional() });

const choice = <const T extends readonly [string, ...string[]]>(values: T) => z.enum(values, "Choose one of the options.");
export const announcementInput = z.object({
  eventId: optional(uuid),
  title: text("a title", 150),
  content: body("the announcement", 8000),
  category: choice(p.categories),
  priority: choice(p.priorities),
  visibility: choice(p.visibilities),
});
export const publishInput = z.object({ publishAt: when.nullish() });

const ends = (v: { startAt?: string; endAt?: string | null }) => !v.startAt || !v.endAt || Date.parse(v.endAt) > Date.parse(v.startAt);
const endsAfter = { path: ["endAt"], message: "The end must be after the start." };
const contentFields = {
  milestones: z.object({
    title: text("a title"), description: optional(longText(1000)), milestoneType: choice(p.milestoneTypes), startAt: when, endAt: optional(when),
    status: choice(p.milestoneStates), isPublished: flag,
  }),
  schedule: z.object({
    title: text("a title"), description: optional(longText(1000)), startAt: when, endAt: optional(when), venue: optional(text("the venue")),
    category: choice(p.sessionCategories), notes: optional(longText(500)), isPublished: flag,
  }),
  resources: z.object({
    title: text("a title"), description: optional(longText(500)), resourceType: choice(p.resourceTypes), resourceUrl: secureUrl, visibility: choice(p.resourceVisibilities), isPublished: flag,
  }),
  rules: z.object({ title: text("a title"), content: body("the rule", 10_000), isPublished: flag }),
};
const draft = { isPublished: flag.default(false) };
export const contentCreate = {
  milestones: contentFields.milestones.extend({ ...draft, status: contentFields.milestones.shape.status.default("AUTO") }).refine(ends, endsAfter),
  schedule: contentFields.schedule.extend(draft).refine(ends, endsAfter),
  resources: contentFields.resources.extend(draft),
  rules: contentFields.rules.extend(draft),
};
export const contentUpdate = {
  milestones: contentFields.milestones.partial().refine(ends, endsAfter),
  schedule: contentFields.schedule.partial().refine(ends, endsAfter),
  resources: contentFields.resources.partial(),
  rules: contentFields.rules.partial(),
};
export const reorderInput = z.object({ ids: z.array(uuid).min(1).max(500) });

const registrationField = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/), label: text("the question", 200), type: choice(p.fieldTypes), required: z.boolean(),
  options: z.array(text("an option", 100)).max(30), help: longText(200),
}).refine((f) => f.type !== "SELECT" || f.options.length >= 2, { path: ["options"], message: "Enter at least two options to choose from." });

export const settingsUpdate = z.object({
  isPublished: z.boolean(),
  portalStatus: choice(p.eventStatuses),
  endDate: optional(z.iso.date("Choose a date.")),
  bannerUrl: optional(secureUrl),
  objectives: optional(longText(3000)), eligibility: optional(longText(3000)), eventFormat: optional(longText(3000)), organisingTeam: optional(longText(3000)),
  links: z.array(z.object({ label: text("a name for the link", 80), url: secureUrl })).max(20),
  registrationOpensAt: optional(when), registrationClosesAt: optional(when),
  registrationFee: z.number("Enter an amount.").min(0, "Enter 0 or more.").max(1_000_000, "Enter 1000000 or less.").multipleOf(0.01, "Use at most two decimals."),
  paymentMethod: optional(text("the method", 80)),
  paymentUpiId: optional(z.string().trim().regex(/^[\w.-]{2,100}@[A-Za-z][\w.-]{1,60}$/, "Enter a UPI ID such as name@bank.")),
  paymentInstructions: optional(longText(3000)), paymentDeadline: optional(when),
  requireStudentNumber: z.boolean(),
  teamMin: z.number("Enter a whole number.").int("Enter a whole number.").min(1, "Enter 1 or more.").max(20, "Enter 20 or less."),
  teamMax: z.number("Enter a whole number.").int("Enter a whole number.").min(1, "Enter 1 or more.").max(20, "Enter 20 or less."),
  registrationFields: z.array(registrationField).max(30).refine((list) => new Set(list.map((f) => f.key)).size === list.length, "Two questions have the same key."),
}).partial()
  .refine((v) => v.teamMin === undefined || v.teamMax === undefined || v.teamMax >= v.teamMin, { path: ["teamMax"], message: "The largest team can't be smaller than the smallest." })
  .refine((v) => !v.registrationOpensAt || !v.registrationClosesAt || Date.parse(v.registrationClosesAt) > Date.parse(v.registrationOpensAt), { path: ["registrationClosesAt"], message: "Closing must be after opening." });
