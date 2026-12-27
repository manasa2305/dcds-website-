import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { indiaDay, percent } from "@/lib/utils/format";
import { Problem } from "@/lib/utils/errors";
import type { Report, ReportFilter } from "@/types";
import { listDistributions } from "./distribution-service";
import { listGoodies } from "./goodies-service";
import { listParticipants } from "./participant-service";

/**
 * Attendance totals follow the event and date. Goodies issued and `rows` follow every
 * filter. Remaining inventory follows the goodie filter and is as of now.
 */
export async function getReport(db: SupabaseClient, eventId: string, filter: ReportFilter) {
  const [{ data: everyone }, issues, inventory] = await Promise.all([
    listParticipants(db, eventId, { registrationStatus: "CONFIRMED" }),
    listDistributions(db, eventId),
    listGoodies(db, eventId),
  ]);
  const goodies = inventory.filter((goodie) => !filter.goodieId || goodie.id === filter.goodieId);
  if (filter.goodieId && !goodies.length) throw new Problem("NOT_FOUND", "This item is no longer in the inventory.");

  const onDay = (at: string) => !filter.date || indiaDay(at) === filter.date;
  const people = everyone.map((person) => {
    const checkIns = person.checkIns.filter((c) => onDay(c.checkedInAt));
    return { ...person, checkIns, attendance: checkIns.toSorted((a, b) => Date.parse(a.checkedInAt) - Date.parse(b.checkedInAt))[0] ?? null };
  });
  const present = people.filter((person) => person.attendance).length;

  /** participant → goodie → quantity */
  const issued = new Map<string, Map<string, number>>();
  for (const issue of issues) {
    if (!onDay(issue.issuedAt) || (filter.goodieId && issue.goodieId !== filter.goodieId)) continue;
    const theirs = issued.get(issue.participantId) ?? new Map<string, number>();
    theirs.set(issue.goodieId, (theirs.get(issue.goodieId) ?? 0) + issue.quantity);
    issued.set(issue.participantId, theirs);
  }

  const rows: Report["rows"] = people
    .filter((person) => !filter.attendance || (filter.attendance === "PRESENT") === Boolean(person.attendance))
    .map((person) => {
      const theirs = issued.get(person.id);
      const received = goodies.flatMap(({ id, name }) => (theirs?.has(id) ? [{ goodieId: id, name, quantity: theirs.get(id) as number }] : []));
      return {
        participantId: person.id, participantCode: person.code, participantName: person.name, registrationNumber: person.registrationNumber, college: person.college,
        present: Boolean(person.attendance), checkedInAt: person.attendance?.checkedInAt ?? null, checkIns: person.checkIns,
        goodies: received, totalQuantity: received.reduce((sum, goodie) => sum + goodie.quantity, 0),
      };
    });

  const byGoodie = goodies.map(({ id, name, totalStock, remaining }) => {
    const quantities = rows.flatMap((row) => row.goodies.filter((goodie) => goodie.goodieId === id).map((goodie) => goodie.quantity));
    return { goodieId: id, name, issued: quantities.reduce((a, b) => a + b, 0), recipients: quantities.length, totalStock, remaining };
  });
  return {
    eventId,
    totals: {
      totalParticipants: people.length, present, absent: people.length - present,
      goodiesIssued: byGoodie.reduce((sum, goodie) => sum + goodie.issued, 0),
      remainingInventory: goodies.reduce((sum, goodie) => sum + goodie.remaining, 0),
    },
    attendancePercentage: percent(present, people.length),
    participantsWithGoodies: rows.filter((row) => row.totalQuantity > 0).length,
    byGoodie,
    rows,
  } satisfies Report & Record<string, unknown>;
}
