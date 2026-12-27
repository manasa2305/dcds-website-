import Papa from "papaparse";
import { participantRow } from "@/lib/validation";
import type { ParticipantInput } from "@/types";

/**
 * Reading a participant list. A working baseline that PERSON 3 OWNS from here: replace
 * the inside freely, but keep parseParticipants and its result as they are, because the
 * import dialog depends on them.
 */
export type RowProblem = { line: number; message: string };
export type ParticipantRow = ParticipantInput & { teamName?: string };
export type ParsedParticipants = { rows: ParticipantRow[]; problems: RowProblem[] };

export const TEMPLATE_HEADERS = ["name", "registrationNumber", "email", "phone", "college"] as const;

/** Column titles people actually use, compared without case, spaces or punctuation. */
export const aliases: Record<keyof ParticipantInput, string[]> = {
  name: ["name", "fullname", "participantname", "studentname"],
  registrationNumber: ["registrationnumber", "regno", "regnumber", "registrationno", "registerno", "registernumber", "registrationid", "vitregistrationid", "vitregistrationnumber", "vitregistrationno"],
  email: ["email", "emailid", "emailaddress", "mail"],
  phone: ["phone", "phonenumber", "phoneno", "mobile", "mobilenumber", "contact", "contactnumber"],
  college: ["college", "collegename", "institution", "university"],
};
/** Used when the list has it, and not missed when it doesn't. */
const teamTitles = ["team", "teamname"];
export const plain = (title: string) => title.toLowerCase().replace(/[^a-z]/g, "");

export const MAX_ROWS = 5000;

export async function parseParticipants(file: File): Promise<ParsedParticipants> {
  const parsed = Papa.parse<Record<string, string>>((await file.text()).replace(/^\uFEFF/, ""), { header: true, skipEmptyLines: "greedy" });
  const titles = parsed.meta.fields ?? [];
  const columns = new Map(TEMPLATE_HEADERS.map((field) => [field, titles.find((title) => aliases[field].includes(plain(title)))]));
  const missing = TEMPLATE_HEADERS.filter((field) => !columns.get(field));
  if (missing.length) return { rows: [], problems: [{ line: 1, message: `Missing columns: ${missing.join(", ")}.` }] };
  if (parsed.data.length > MAX_ROWS) return { rows: [], problems: [{ line: 1, message: `The file has more than ${MAX_ROWS} rows. Split it up.` }] };

  const teamColumn = titles.find((title) => teamTitles.includes(plain(title)));
  const rows: ParticipantRow[] = [];
  const problems: RowProblem[] = [];
  const seen = new Set<string>();
  parsed.data.forEach((raw, i) => {
    const line = i + 2; // The titles are line 1.
    const row = participantRow.safeParse({ ...Object.fromEntries(TEMPLATE_HEADERS.map((field) => [field, raw[columns.get(field) ?? ""] ?? ""])), teamName: (teamColumn && raw[teamColumn]?.trim()) || undefined });
    if (!row.success) {
      problems.push({ line, message: row.error.issues.map((issue) => issue.message).join(" ") });
      return;
    }
    const key = row.data.registrationNumber.toLowerCase();
    if (seen.has(key)) {
      problems.push({ line, message: `${row.data.registrationNumber} appears more than once in the file.` });
      return;
    }
    seen.add(key);
    rows.push(row.data);
  });
  return { rows, problems };
}
