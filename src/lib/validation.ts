import { z } from "zod";
import { statusChoiceSchema, roleSchema } from "@/types/schemas";

/** What people type into forms, with the messages they see. */
const text = (label: string, max = 120) => z.string().trim().min(1, `Enter ${label}.`).max(max, `Keep this under ${max} characters.`);
const whole = (min: number) =>
  z
    .string()
    .trim()
    .regex(/^\d{1,7}$/, "Enter a whole number.")
    .transform(Number)
    .refine((value) => value >= min, `Enter ${min} or more.`);

export const eventForm = z
  .object({
    name: text("a name for the event"),
    description: z.string().trim().max(600, "Keep this under 600 characters."),
    date: z.iso.date("Choose a date."),
    endDate: z.union([z.literal("").transform(() => null), z.iso.date("Choose a date.")]),
    startTime: z.string().min(1, "Choose a start time."),
    endTime: z.string().min(1, "Choose an end time."),
    /** Only asked for when there are several days. */
    eveningFrom: z.string().min(1, "Choose a time.").optional(),
    venue: text("the venue"),
    capacity: whole(1),
    status: statusChoiceSchema,
  })
  .refine((e) => !e.startTime || !e.endTime || e.endTime > e.startTime, { path: ["endTime"], message: "The end must be after the start." })
  .refine((e) => !e.endDate || e.endDate >= e.date, { path: ["endDate"], message: "The last day can't be before the first." })
  .refine((e) => !e.eveningFrom || e.eveningFrom > e.startTime, { path: ["eveningFrom"], message: "This must be after the event starts." });

export const participantForm = z.object({
  name: text("the participant's name"),
  registrationNumber: text("a registration number", 40),
  email: z.string().trim().pipe(z.email("Enter a valid email address.")),
  phone: z.string().trim().regex(/^\+?[\d\s-]{7,16}$/, "Enter a valid phone number."),
  college: text("the college"),
});
/** A list may also say which team someone is in. */
export const participantRow = participantForm.extend({ teamName: z.string().trim().max(80, "Keep the team name under 80 characters.").optional() });

export const goodieForm = z.object({
  name: text("a name for the item", 60),
  description: z.string().trim().max(200, "Keep this under 200 characters."),
  initialStock: whole(0),
  maxPerParticipant: whole(1),
  lowStockAt: whole(0),
  staffCanIssue: z.literal("on").optional().transform(Boolean),
});
export const goodieUpdateForm = goodieForm.omit({ initialStock: true });
export const stockForm = z.object({ quantity: whole(1) });

export const staffForm = z.object({
  name: text("a name"),
  email: z.string().trim().pipe(z.email("Enter a valid email address.")),
  role: roleSchema,
  /** Left empty when editing: the password stays as it is. */
  password: z.string().max(72, "Keep this under 72 characters.").refine((value) => !value || value.length >= 8, "Use 8 characters or more.").transform((value) => value || undefined).optional(),
});
/** Without a password, a new account couldn't sign in. */
export const newStaffForm = staffForm.refine((value) => value.password, { path: ["password"], message: "Enter a password." });

export const signInForm = z.object({
  email: z.string().trim().pipe(z.email("Enter a valid email address.")),
  password: z.string().min(1, "Enter your password."),
});
