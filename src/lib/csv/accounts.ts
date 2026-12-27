import Papa from "papaparse";
import type { AccountRow } from "@/types/portal";
import { aliases, MAX_ROWS, plain } from "./participants";

const fields = ["name", "email", "registrationNumber"] as const;
const titles = { name: "Participant Name", email: "Email Address", registrationNumber: "VIT Registration ID" };

/** Only what identifies a person is read. The server checks each row, so one that is wrong is reported there with the rest. */
export async function parseAccounts(file: File): Promise<{ rows: AccountRow[]; problem?: string }> {
  const { data, meta } = Papa.parse<Record<string, string>>((await file.text()).replace(/^\uFEFF/, ""), { header: true, skipEmptyLines: "greedy" });
  const columns = fields.map((field) => meta.fields?.find((title) => aliases[field].includes(plain(title))));
  const missing = fields.filter((_, i) => !columns[i]);
  if (missing.length) return { rows: [], problem: `Missing columns: ${missing.map((field) => titles[field]).join(", ")}.` };
  if (!data.length) return { rows: [], problem: "There is nobody in this file." };
  if (data.length > MAX_ROWS) return { rows: [], problem: `The file has more than ${MAX_ROWS} rows. Split it up.` };
  const [name, email, registrationNumber] = columns.map((title) => title ?? "");
  return { rows: data.map((row) => ({ name: row[name]?.trim() ?? "", email: row[email]?.trim() ?? "", registrationNumber: row[registrationNumber]?.trim() ?? "" })) };
}
