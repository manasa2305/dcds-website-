import Papa from "papaparse";
import { formatDateTime } from "@/lib/utils/format";
import { isSame, isSeveral, sessionName, sessionsOf } from "@/lib/utils/sessions";
import type { AttendanceRecord, CheckIn, Distribution, Goodie, OpsEvent, Participant, Report } from "@/types";
import type { AssistantList } from "@/types/assistant";
import type { AccountResult } from "@/types/portal";
import { TEMPLATE_HEADERS } from "./participants";

export type Login = Pick<AccountResult, "name" | "email" | "registrationNumber" | "message" | "temporaryPassword">;

/**
 * Downloads. A working baseline that PERSON 3 OWNS from here: change columns and
 * formats freely, but keep the function names, because the buttons call them.
 */
function download(name: string, rows: Record<string, string | number>[], columns: string[]) {
  // escapeFormulae stops a name such as "=HYPERLINK(...)" from running when the file is opened in a spreadsheet.
  const csv = Papa.unparse(rows, { columns, escapeFormulae: true });
  // The byte order mark makes Excel read the file as UTF-8.
  const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: `${name}.csv` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const fileName = (event: string, what: string) => `${event.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "event"}-${what}`;
const when = (at: string | null | undefined) => (at ? formatDateTime(at) : "");

/** A column for each morning and evening, at events that have them. */
const times = (event: OpsEvent) => (isSeveral(event) ? sessionsOf(event) : []);
const timesOf = (event: OpsEvent, checkIns: CheckIn[]) => Object.fromEntries(times(event).map((s) => [sessionName(s), when(checkIns.find((c) => isSame(c, s))?.checkedInAt)]));

/** For mail merge: one line for each person, with everything their email has to say. */
export const downloadLogins = (logins: Login[]) =>
  download(`participant-logins-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-")}`,
    logins.map((l) => ({ name: l.name, email: l.email, registration_number: l.registrationNumber, temporary_password: l.temporaryPassword ?? "", login_page: `${location.origin}/portal/login`, note: l.temporaryPassword ? "" : l.message })),
    ["name", "email", "registration_number", "temporary_password", "login_page", "note"]);
export const downloadAccountTemplate = () => download("participant-accounts-template", [], ["Participant Name", "Email Address", "VIT Registration ID"]);

export const downloadTemplate = () => download("participants-template", [], [...TEMPLATE_HEADERS]);

export const exportParticipants = (event: OpsEvent, people: Participant[]) =>
  download(
    fileName(event.name, "participants"),
    people.map((p) => ({
      "Participant ID": p.code, Name: p.name, "Registration number": p.registrationNumber, Email: p.email, Phone: p.phone, College: p.college,
      Attendance: p.attendance ? "Present" : "Absent", "Checked in": when(p.attendance?.checkedInAt), Method: p.attendance?.method ?? "", ...timesOf(event, p.checkIns),
    })),
    ["Participant ID", "Name", "Registration number", "Email", "Phone", "College", "Attendance", "Checked in", "Method", ...times(event).map(sessionName)],
  );

export const exportAttendance = (event: OpsEvent, records: AttendanceRecord[]) =>
  download(
    fileName(event.name, "attendance"),
    records.map((r) => ({ "Participant ID": r.participantCode, Name: r.participantName, Session: sessionName(r), "Checked in": when(r.checkedInAt), Method: r.method, Organiser: r.checkedInBy })),
    ["Participant ID", "Name", ...(isSeveral(event) ? ["Session"] : []), "Checked in", "Method", "Organiser"],
  );

export const exportInventory = (event: string, goodies: Goodie[]) =>
  download(
    fileName(event, "inventory"),
    goodies.map((g) => ({
      Item: g.name, Description: g.description, "Initial stock": g.initialStock, "Total stock": g.totalStock,
      Distributed: g.distributed, Remaining: g.remaining, "Limit per participant": g.maxPerParticipant,
    })),
    ["Item", "Description", "Initial stock", "Total stock", "Distributed", "Remaining", "Limit per participant"],
  );

export const exportDistributions = (event: string, list: Distribution[]) =>
  download(
    fileName(event, "distribution"),
    list.map((d) => ({ "Participant ID": d.participantCode, Name: d.participantName, Item: d.goodieName, Quantity: d.quantity, Organiser: d.issuedBy, Issued: when(d.issuedAt) })),
    ["Participant ID", "Name", "Item", "Quantity", "Organiser", "Issued"],
  );

/** A list that the assistant found. */
export const exportList = ({ title, columns, rows }: AssistantList) =>
  download(fileName(title, "list"), rows.map((row) => Object.fromEntries(columns.map((column, i) => [column, row[i] ?? ""]))), columns);

export const exportReport = (event: OpsEvent, report: Report) =>
  download(
    fileName(event.name, "report"),
    report.rows.map((r) => ({
      "Participant ID": r.participantCode, Name: r.participantName, "Registration number": r.registrationNumber, College: r.college,
      Attendance: r.present ? "Present" : "Absent", "Checked in": when(r.checkedInAt),
      Goodies: r.goodies.map((g) => `${g.name} x${g.quantity}`).join("; "), "Total items": r.totalQuantity, ...timesOf(event, r.checkIns),
    })),
    ["Participant ID", "Name", "Registration number", "College", "Attendance", "Checked in", "Goodies", "Total items", ...times(event).map(sessionName)],
  );
