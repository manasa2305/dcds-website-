import "server-only";
import { z } from "zod";
import type { Caller } from "@/lib/auth/get-user";
import { formatDateTime, formatMoney, indiaDay } from "@/lib/utils/format";
import type { OpsEvent } from "@/types";
import type { AssistantList } from "@/types/assistant";
import type { ParticipantAccount } from "@/types/portal";
import { ticketStatuses } from "@/types/support";
import { listAccounts } from "./account-service";
import { readAll } from "./database";
import type { IssueRow } from "./distribution-service";
import { toParticipant, type RegistrationRow } from "./participant-service";
import { listStaff } from "./staff-service";
import { listOpsTickets } from "./support-service";

/**
 * Lists with people's details. They go from the database to the screen of whoever asked. The model only gets the
 * number of rows, never a name, so nothing personal is passed to the AI service.
 */
const MOST_ROWS = 3000;
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const part = z.string().max(100).optional();
const heading = z.string().max(80).describe("A short heading for the list, such as: Absent second-years");

type Row = RegistrationRow & { participant_id: string; payment_status: "NOT_REQUIRED" | "PENDING" | "APPROVED" | "REJECTED"; amount_due: number | string; registration_source: string; created_at: string };
type Person = { row: Row; event: string; account?: ParticipantAccount; goodies: IssueRow[] };

const words = { PRESENT: "Present", ABSENT: "Absent", PENDING: "Pending", CONFIRMED: "Confirmed", CANCELLED: "Cancelled", NOT_REQUIRED: "Nothing to pay", APPROVED: "Approved", REJECTED: "Rejected", NONE: "No account", TEMPORARY: "Not logged in yet", ACTIVE: "Active" };

function invitationText(account: ParticipantAccount | undefined): string {
  const invitation = account?.invitation;
  if (!invitation) return account?.status === "NONE" ? "Not sent, no account yet" : account?.status === "ACTIVE" ? "Not sent, account already active" : "Not sent";
  const at = invitation.sentAt ? `, ${formatDateTime(invitation.sentAt)}` : "";
  if (invitation.status === "PENDING") return "Waiting to be sent";
  if (invitation.status === "FAILED") return `Failed${invitation.message ? `: ${invitation.message}` : ""}`;
  return invitation.status === "ACCEPTED" ? `Sent${at}, password set` : `Sent${at}`;
}
const invitationState = (account: ParticipantAccount | undefined) => {
  const status = account?.invitation?.status;
  return status === "ACCEPTED" || status === "SENT" ? "SENT" : status === "PENDING" ? "WAITING" : status === "FAILED" ? "FAILED" : "NOT_SENT";
};

const columns: Record<string, [string, (p: Person) => string]> = {
  email: ["Email", ({ row }) => row.email ?? ""],
  phone: ["Phone", ({ row }) => row.phone ?? ""],
  registration_number: ["Registration number", ({ row }) => row.registration_number],
  college: ["College", ({ row }) => row.college ?? ""],
  department: ["Department", ({ row }) => row.department ?? ""],
  year: ["Year", ({ row }) => row.year ?? ""],
  registration_status: ["Registration", ({ row }) => words[row.registration_status]],
  registered_on: ["Registered", ({ row }) => formatDateTime(row.created_at)],
  attendance: ["Attendance", ({ row }) => (row.check_ins.length ? row.check_ins.map((c) => formatDateTime(c.checkedInAt)).join("; ") : "Absent")],
  goodies: ["Goodies", ({ goodies }) => goodies.map((g) => `${g.item_name} x${g.quantity}`).join(", ") || "None"],
  answers: ["Form answers", ({ row }) => (toParticipant(row).details ?? []).map((d) => `${d.label}: ${d.value}`).join("; ")],
};
const adminColumns: typeof columns = {
  payment: ["Payment", ({ row }) => `${words[row.payment_status]}${Number(row.amount_due) ? `, ${formatMoney(Number(row.amount_due))}` : ""}`],
  account: ["Account", ({ account }) => words[account?.status ?? "NONE"]],
  invitation_email: ["Invitation email", ({ account }) => invitationText(account)],
};

const names = (list: object) => Object.keys(list) as [string, ...string[]];

const adminFilters = {
  paymentStatus: z.enum(["NOT_REQUIRED", "PENDING", "APPROVED", "REJECTED"]).optional(),
  account: z.enum(["NONE", "TEMPORARY", "ACTIVE"]).optional().describe("TEMPORARY: has an account, but never set a password"),
  invitationEmail: z.enum(["SENT", "NOT_SENT", "WAITING", "FAILED"]).optional().describe("The email that invites them to set up their account"),
};
/** What the model may ask for. Payments, accounts and emails are for admins only. */
export const peopleInput = (admin: boolean) => z.object({
  heading,
  eventIds: z.array(z.string()).max(50).optional().describe("Leave out for every event this person can see"),
  search: part.describe("Finds one person: all or part of a name, participant ID, registration number, email or phone, as the user typed it"),
  registrationStatus: z.enum(["CONFIRMED", "PENDING", "CANCELLED", "ALL"]).optional().describe("Everyone but cancelled when left out"),
  attendance: z.enum(["PRESENT", "ABSENT"]).optional().describe("PRESENT: checked in at least once"),
  session: z.object({ day: z.number().int().min(1), slot: z.enum(["MORNING", "EVENING"]), came: z.boolean() }).optional().describe("Who came to, or missed, one session of an event of several days"),
  college: part, department: part,
  year: z.string().max(20).optional(),
  registeredFrom: day.optional().describe("YYYY-MM-DD in India, that day included"),
  registeredTo: day.optional().describe("YYYY-MM-DD in India, that day included"),
  goodies: z.object({ received: z.boolean(), item: part.describe("Part of the item's name. Leave out for any item") }).optional(),
  missing: z.enum(["email", "phone", "college", "department", "year"]).optional().describe("People for whom this wasn't given"),
  // For anyone else these are dropped before they get further.
  ...((admin ? adminFilters : {}) as typeof adminFilters),
  columns: z.array(z.enum(names(admin ? { ...columns, ...adminColumns } : columns))).max(14).optional().describe("What to show beside the name and participant ID. Choose what the question is about"),
  newestFirst: z.boolean().optional().describe("By when they registered. By name when left out"),
  limit: z.number().int().min(1).max(MOST_ROWS).optional(),
});
type PeopleInput = z.output<ReturnType<typeof peopleInput>>;

export async function peopleList({ db, user }: Caller, events: OpsEvent[], input: PeopleInput): Promise<{ list: AssistantList; told: object }> {
  const admin = user.role === "ADMIN";
  const shown = new Set(input.columns ?? []);
  // What was asked about is always there to see.
  for (const [asked, column] of [[input.attendance ?? input.session, "attendance"], [input.goodies, "goodies"], [input.paymentStatus, "payment"], [input.account, "account"], [input.invitationEmail, "invitation_email"], [input.college, "college"], [input.department, "department"], [input.year, "year"]] as const) if (asked) shown.add(column);
  if (!shown.size) for (const column of ["email", "department", "attendance"]) shown.add(column);

  const ids = events.map((e) => e.id);
  const withAccounts = admin && (shown.has("account") || shown.has("invitation_email"));
  const [rows, issues, accounts] = await Promise.all([
    ids.length ? readAll<Row>((from, to) => {
      let q = db.from("registration_details").select("*", { count: "exact" }).in("event_id", ids);
      for (const word of input.search?.toLowerCase().split(/\s+/).filter(Boolean) ?? []) q = q.like("search_text", `%${word.replace(/[\\%_]/g, "\\$&")}%`);
      return q.order("id").range(from, to);
    }) : [],
    shown.has("goodies") && ids.length ? readAll<IssueRow>((from, to) => db.from("issue_details").select("*", { count: "exact" }).in("event_id", ids).order("id").range(from, to)) : [],
    withAccounts ? listAccounts(db) : [],
  ]);
  const issuesOf = Map.groupBy(issues, (i) => i.registration_id);
  const accountOf = new Map(accounts.map((a) => [a.participantId, a]));
  const nameOf = new Map(events.map((e) => [e.id, e.name]));
  const has = (value: string | null, wanted?: string) => !wanted || (value ?? "").toLowerCase().includes(wanted.trim().toLowerCase());

  const people = rows
    .map((row): Person => ({ row, event: nameOf.get(row.event_id) ?? "", account: accountOf.get(row.participant_id), goodies: issuesOf.get(row.id) ?? [] }))
    .filter(({ row, account, goodies }) => {
      const on = indiaDay(row.created_at);
      const came = input.session && row.check_ins.some((c) => c.day === input.session?.day && c.slot === input.session.slot);
      return (input.registrationStatus === "ALL" || (input.registrationStatus ? row.registration_status === input.registrationStatus : row.registration_status !== "CANCELLED")) &&
        (!input.attendance || (input.attendance === "PRESENT") === Boolean(row.attendance_id)) && (!input.session || came === input.session.came) &&
        has(row.college, input.college) && has(row.department, input.department) && (!input.year || (row.year ?? "").trim().toLowerCase() === input.year.trim().toLowerCase()) &&
        (!input.registeredFrom || on >= input.registeredFrom) && (!input.registeredTo || on <= input.registeredTo) &&
        (!input.goodies || goodies.some((g) => has(g.item_name, input.goodies?.item)) === input.goodies.received) && (!input.missing || !row[input.missing]?.trim()) &&
        (!input.paymentStatus || row.payment_status === input.paymentStatus) && (!input.account || (account?.status ?? "NONE") === input.account) &&
        (!input.invitationEmail || invitationState(account) === input.invitationEmail);
    })
    .sort((a, b) => (input.newestFirst ? b.row.created_at.localeCompare(a.row.created_at) : a.row.full_name.localeCompare(b.row.full_name)));

  const all = { ...columns, ...(admin && adminColumns) };
  const extra = Object.keys(all).filter((key) => shown.has(key)).map((key) => all[key]);
  const several = events.length > 1;
  const listed = people.slice(0, Math.min(input.limit ?? MOST_ROWS, MOST_ROWS));
  return {
    list: {
      title: input.heading, columns: ["Name", "Participant ID", ...(several ? ["Event"] : []), ...extra.map(([title]) => title)],
      rows: listed.map((p) => [p.row.full_name, p.row.code, ...(several ? [p.event] : []), ...extra.map(([, value]) => value(p))]),
    },
    told: { matchingRegistrations: people.length, differentPeople: new Set(people.map((p) => p.row.participant_id)).size, listed: listed.length },
  };
}

export const ticketsInput = z.object({
  heading, status: z.enum([...ticketStatuses, "NOT_RESOLVED"]).optional(), category: part.describe("Part of the category's name"), nobodyAssigned: z.boolean().optional(),
});
export async function ticketList({ db, user }: Caller, input: z.output<typeof ticketsInput>): Promise<{ list: AssistantList; told: object }> {
  const { tickets } = await listOpsTickets(db, user.role === "ADMIN");
  const found = tickets.filter((t) => (!input.status || (input.status === "NOT_RESOLVED" ? !["RESOLVED", "CLOSED"].includes(t.status) : t.status === input.status)) &&
    t.categoryName.toLowerCase().includes((input.category ?? "").trim().toLowerCase()) && (!input.nobodyAssigned || !t.assignedAgentId));
  const plain = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replaceAll("_", " ");
  return {
    list: {
      title: input.heading, columns: ["Subject", "Ticket", "From", "Category", "Status", "Priority", "Assigned to", "Updated"],
      rows: found.slice(0, MOST_ROWS).map((t) => [t.subject, t.ticketNumber, t.requesterName, t.categoryName, plain(t.status), plain(t.priority), t.assignedAgentName ?? "Nobody", formatDateTime(t.updatedAt)]),
    },
    told: { tickets: found.length },
  };
}

export async function organiserList({ db }: Caller, events: OpsEvent[], every: boolean, title: string): Promise<{ list: AssistantList; told: object }> {
  const nameOf = new Map(events.map((e) => [e.id, e.name]));
  const found = (await listStaff(db)).filter((m) => every || m.role === "ADMIN" || m.assignedEventIds.some((id) => nameOf.has(id)));
  return {
    list: {
      title, columns: ["Name", "Email", "Role", "Assigned to"],
      rows: found.map((m) => [m.name, m.email, m.role === "ADMIN" ? "Admin" : "Organiser", m.role === "ADMIN" ? "Every event" : m.assignedEventIds.flatMap((id) => nameOf.get(id) ?? []).join(", ") || "No event"]),
    },
    told: { admins: found.filter((m) => m.role === "ADMIN").length, organisers: found.filter((m) => m.role !== "ADMIN").length },
  };
}
