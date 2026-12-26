import Papa from "papaparse";
import { formatDateTime } from "@/lib/utils/format";
import type { AttendanceRecord, Distribution, Goodie, Participant, Report } from "@/types";
import { TEMPLATE_HEADERS } from "./participants";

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

export const downloadTemplate = () => download("participants-template", [], [...TEMPLATE_HEADERS]);

export const exportParticipants = (event: string, people: Participant[]) =>
  download(
    fileName(event, "participants"),
    people.map((p) => ({
      "Participant ID": p.code, Name: p.name, "Registration number": p.registrationNumber, Email: p.email, Phone: p.phone, College: p.college,
      Attendance: p.attendance ? "Present" : "Absent", "Checked in": when(p.attendance?.checkedInAt), Method: p.attendance?.method ?? "",
    })),
    ["Participant ID", "Name", "Registration number", "Email", "Phone", "College", "Attendance", "Checked in", "Method"],
  );

export const exportAttendance = (event: string, records: AttendanceRecord[]) =>
  download(
    fileName(event, "attendance"),
    records.map((r) => ({ "Participant ID": r.participantCode, Name: r.participantName, "Checked in": when(r.checkedInAt), Method: r.method, Organiser: r.checkedInBy })),
    ["Participant ID", "Name", "Checked in", "Method", "Organiser"],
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

export const exportReport = (event: string, report: Report) =>
  download(
    fileName(event, "report"),
    report.rows.map((r) => ({
      "Participant ID": r.participantCode, Name: r.participantName, "Registration number": r.registrationNumber, College: r.college,
      Attendance: r.present ? "Present" : "Absent", "Checked in": when(r.checkedInAt),
      Goodies: r.goodies.map((g) => `${g.name} x${g.quantity}`).join("; "), "Total items": r.totalQuantity,
    })),
    ["Participant ID", "Name", "Registration number", "College", "Attendance", "Checked in", "Goodies", "Total items"],
  );
