import "server-only";
import { z } from "zod";
import type { Caller } from "@/lib/auth/get-user";
import { Problem } from "@/lib/utils/errors";
import { formatDateTime, formatDays, indiaDay, percent } from "@/lib/utils/format";
import type { AssistantList } from "@/types/assistant";
import { listAccounts } from "./account-service";
import { organiserList, peopleInput, peopleList, ticketList, ticketsInput } from "./assistant-lists";
import { listAttendance } from "./attendance-service";
import { getSettings, listContent, listOpsAnnouncements } from "./content-service";
import { readAll } from "./database";
import { listDistributions } from "./distribution-service";
import { listEvents } from "./event-service";
import { listGoodies } from "./goodies-service";
import { listOpsTickets } from "./support-service";

/**
 * What the assistant can look up. Everything is read as the person who asks, so it can never count what they
 * may not see. The model gets counts and what an event's page says. Lists with people's details go to `lists`, for the
 * screen only: names, emails and phone numbers of participants never leave for the AI service.
 * There is nothing here that changes anything.
 */
type Row = {
  id: string; event_id: string; participant_id: string; registration_status: string; payment_status: string; amount_due: number | string; registration_source: string;
  college: string | null; department: string | null; year: string | null; attendance_id: string | null; created_at: string;
};
const MOST_GROUPS = 60;
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const eventIds = z.array(z.string()).max(50).optional().describe("IDs from list_events. Leave out for every event this person can see.");

const add = (map: Map<string, number>, key: string, by = 1) => map.set(key, (map.get(key) ?? 0) + by);
/** The largest first. What is left out is still counted, so the parts always make the whole. */
function largest(counts: Map<string, number>) {
  const all = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const rest = all.slice(MOST_GROUPS);
  return {
    numberOfGroups: all.length,
    groups: all.slice(0, MOST_GROUPS).map(([name, count]) => ({ name, count })),
    ...(rest.length && { smallerGroupsNotListed: { groups: rest.length, count: rest.reduce((sum, [, n]) => sum + n, 0) } }),
  };
}
/** People type "CSE", "cse" and " Cse ". They are one group, under the first spelling met. */
const spellings = () => {
  const seen = new Map<string, string>();
  return (value: string | null) => {
    const plain = value?.trim().replace(/\s+/g, " ").slice(0, 80);
    if (!plain) return "Not given";
    const key = plain.toLowerCase();
    if (!seen.has(key)) seen.set(key, plain);
    return seen.get(key) as string;
  };
};
export type Lookup = { name: string; description: string; parameters?: Record<string, unknown>; run: (args: unknown) => Promise<{ failed: boolean; text: string }> };
/** Only the parts of a schema that every Gemini model reads. The full one is still checked when a lookup runs. */
function outline(schema: unknown): Record<string, unknown> | undefined {
  const { type, description, enum: choices, items, properties, required } = schema as Record<string, unknown>;
  const fields = Object.entries((properties as object | undefined) ?? {});
  if (type === "object" && !fields.length) return undefined;
  return {
    type, ...(description !== undefined && { description }), ...(choices !== undefined && { enum: choices }), ...(items !== undefined && { items: outline(items) }),
    ...(fields.length > 0 && { properties: Object.fromEntries(fields.map(([name, field]) => [name, outline(field)])) }), ...(required !== undefined && { required }),
  };
}
const rupees = (value: number) => Math.round(value * 100) / 100;

export function figuresFor(caller: Caller) {
  const { user, db } = caller;
  const lists: AssistantList[] = [];
  /** Tells the model only how many there are. */
  const show = ({ list, told }: { list: AssistantList; told: object }) => {
    if (list.rows.length && !lists.some((l) => JSON.stringify(l) === JSON.stringify(list))) lists.push(list);
    return { ...told, shownToTheUser: list.rows.length ? "The list is on their screen, under your answer. You can't see the names." : "Nothing matched, so there is no list." };
  };
  const admin = user.role === "ADMIN";
  const sources = new Set<string>();
  let events: ReturnType<typeof listEvents> | undefined;
  /** Refuses an event they can't see. Otherwise the answer would be a wrong 0. */
  const chosen = async (ids?: string[]) => {
    const all = await (events ??= listEvents(db));
    if (!ids?.length) return all;
    return [...new Set(ids)].map((id) => {
      const event = all.find((e) => e.id === id.toLowerCase());
      if (!event) throw new Problem("NOT_FOUND", `There is no event with the ID ${id} that this person can see. Use list_events.`);
      return event;
    });
  };
  const registrations = async (ids?: string[]) => {
    const wanted = await chosen(ids);
    const rows = await readAll<Row>((from, to) => {
      const query = db.from("registration_details").select("id, event_id, participant_id, registration_status, payment_status, amount_due, registration_source, college, department, year, attendance_id, created_at", { count: "exact" });
      return (ids?.length ? query.in("event_id", wanted.map((e) => e.id)) : query).order("id").range(from, to);
    });
    return { rows, wanted, nameOf: (id: string) => wanted.find((e) => e.id === id)?.name ?? "Unknown" };
  };

  /** Says what was looked up under the answer, and keeps the database's own words out of the conversation. */
  const tool = <S extends z.ZodType>(name: string, source: string, description: string, input: S, look: (input: z.output<S>) => Promise<unknown>): Lookup => ({
    name, description, parameters: outline(z.toJSONSchema(input, { io: "input" })),
    run: async (args) => {
      const checked = input.safeParse(args);
      if (!checked.success) return { failed: true, text: `Not valid: ${checked.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ").slice(0, 500)}` };
      try {
        const text = JSON.stringify(await look(checked.data));
        sources.add(source);
        return { failed: false, text };
      } catch (error) {
        if (error instanceof Problem) return { failed: true, text: error.message };
        console.error(`Assistant lookup ${name} failed:`, error);
        return { failed: true, text: "This couldn't be read just now." };
      }
    },
  });

  const groups = ["event", "college", "department", "year", "registration_status", "attendance", "registered_by", "registration_day", ...(admin ? ["payment_status"] : [])] as [string, ...string[]];
  const tools = [
    tool("list_events", "Events", "Every event this person can see, with its ID, dates, venue, status, capacity, confirmed registrations, and how many people attended at least once. Also gives totals. Call this first to find an event's ID by name.",
      z.object({}), async () => {
        const all = await chosen();
        const sum = (key: "registeredCount" | "presentCount") => all.reduce((total, e) => total + e[key], 0);
        return {
          numberOfEvents: all.length, totalConfirmedRegistrations: sum("registeredCount"), totalAttended: sum("presentCount"),
          events: all.map((e) => ({
            id: e.id, name: e.name, dates: formatDays(e.date, e.endDate ?? null), firstDay: e.date, lastDay: e.endDate ?? e.date, from: e.startTime, to: e.endTime, venue: e.venue, status: e.status, capacity: e.capacity,
            confirmedRegistrations: e.registeredCount, placesLeft: Math.max(0, e.capacity - e.registeredCount), attended: e.presentCount, notAttended: Math.max(0, e.registeredCount - e.presentCount), attendancePercent: percent(e.presentCount, e.registeredCount),
          })),
        };
      }),

    tool("count_registrations", "Participants", "Counts registrations and the different people behind them, with any filters, and optionally in groups. One person registered for two events is two registrations and one person. Counts confirmed registrations unless another status is asked for.",
      z.object({
        eventIds,
        registrationStatus: z.enum(["CONFIRMED", "PENDING", "CANCELLED", "ALL"]).optional().describe("CONFIRMED when left out"),
        attendance: z.enum(["PRESENT", "ABSENT"]).optional().describe("PRESENT: checked in at least once"),
        college: z.string().max(80).optional().describe("Part of the name, in any case"),
        department: z.string().max(80).optional().describe("Part of the name, in any case"),
        year: z.string().max(20).optional().describe("Year of study, exactly as it appears when grouped by year"),
        registeredFrom: day.optional().describe("YYYY-MM-DD in India, that day included"),
        registeredTo: day.optional().describe("YYYY-MM-DD in India, that day included"),
        groupBy: z.enum(groups).optional(),
      }), async (q) => {
        const { rows, nameOf } = await registrations(q.eventIds);
        const status = q.registrationStatus ?? "CONFIRMED";
        const has = (value: string | null, part?: string) => !part || (value ?? "").toLowerCase().includes(part.trim().toLowerCase());
        const found = rows.filter((r) => {
          const on = indiaDay(r.created_at);
          return (status === "ALL" || r.registration_status === status) && (!q.attendance || (q.attendance === "PRESENT") === Boolean(r.attendance_id)) &&
            has(r.college, q.college) && has(r.department, q.department) && (!q.year || (r.year ?? "").trim().toLowerCase() === q.year.trim().toLowerCase()) &&
            (!q.registeredFrom || on >= q.registeredFrom) && (!q.registeredTo || on <= q.registeredTo);
        });
        const written = spellings();
        const keyOf: Record<string, (r: Row) => string> = {
          event: (r) => nameOf(r.event_id), college: (r) => written(r.college), department: (r) => written(r.department), year: (r) => written(r.year),
          registration_status: (r) => r.registration_status, payment_status: (r) => r.payment_status, attendance: (r) => (r.attendance_id ? "PRESENT" : "ABSENT"),
          registered_by: (r) => (r.registration_source === "PORTAL" ? "Themselves, in the portal" : "An organiser"), registration_day: (r) => indiaDay(r.created_at),
        };
        const counts = new Map<string, number>();
        if (q.groupBy) for (const r of found) add(counts, keyOf[q.groupBy](r));
        return { countedStatus: status, registrations: found.length, differentPeople: new Set(found.map((r) => r.participant_id)).size, ...(q.groupBy && { groupedBy: q.groupBy, ...largest(counts) }) };
      }),

    tool("attendance_figures", "Attendance", "Check-ins of one event: how many people came at all, how many at each session (events of several days have a morning and an evening each day), how many came to every session held so far, and check-ins by hour and by method.",
      z.object({ eventId: z.string().describe("An ID from list_events") }), async ({ eventId }) => {
        const [event] = await chosen([eventId]);
        const records = await listAttendance(db, event.id);
        const [sessions, hours, methods, each] = [new Map<string, number>(), new Map<string, number>(), new Map<string, number>(), new Map<string, number>()];
        for (const r of records) {
          add(sessions, event.endDate ? `Day ${r.day}, ${r.slot.toLowerCase()}` : "The event");
          add(hours, `${indiaDay(r.checkedInAt)} ${new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(new Date(r.checkedInAt))}:00`);
          add(methods, r.method);
          add(each, r.participantId);
        }
        const list = (map: Map<string, number>) => [...map].sort(([a], [b]) => a.localeCompare(b)).map(([name, count]) => ({ name, count }));
        return {
          event: event.name, confirmedRegistrations: event.registeredCount, peopleWhoCame: event.presentCount, notYet: Math.max(0, event.registeredCount - event.presentCount), attendancePercent: percent(event.presentCount, event.registeredCount),
          checkInsAltogether: records.length, bySession: list(sessions), cameToEverySessionWithCheckIns: sessions.size ? [...each.values()].filter((n) => n === sessions.size).length : 0, byHourInIndia: list(hours).slice(-72), byMethod: list(methods),
        };
      }),

    tool("goodies_figures", "Goodies", "Goodies of one event: for each item the stock, how many were handed out, how many are left, and how many different people received it.",
      z.object({ eventId: z.string().describe("An ID from list_events") }), async ({ eventId }) => {
        const [event] = await chosen([eventId]);
        const [goodies, issues] = await Promise.all([listGoodies(db, event.id), listDistributions(db, event.id)]);
        const people = (id?: string) => new Set(issues.filter((i) => !id || i.goodieId === id).map((i) => i.participantId)).size;
        const sum = (key: "totalStock" | "distributed" | "remaining") => goodies.reduce((total, g) => total + g[key], 0);
        return {
          event: event.name, totals: { stock: sum("totalStock"), handedOut: sum("distributed"), left: sum("remaining"), peopleWhoReceivedSomething: people() },
          items: goodies.map((g) => ({ name: g.name, stock: g.totalStock, handedOut: g.distributed, left: g.remaining, runningLow: g.remaining <= g.lowStockAt, mostPerPerson: g.maxPerParticipant, peopleWhoReceivedIt: people(g.id) })),
        };
      }),

    tool("support_figures", "Support", "Support tickets this person handles, counted by status, category and priority, and how many nobody has taken.",
      z.object({}), async () => {
        const { tickets } = await listOpsTickets(db, admin);
        const by = (key: "status" | "categoryName" | "priority") => {
          const counts = new Map<string, number>();
          for (const t of tickets) add(counts, t[key]);
          return largest(counts).groups;
        };
        const active = tickets.filter((t) => t.status !== "CLOSED" && t.status !== "RESOLVED");
        return { tickets: tickets.length, notResolvedYet: active.length, notResolvedAndNobodyAssigned: active.filter((t) => !t.assignedAgentId).length, byStatus: by("status"), byCategory: by("categoryName"), byPriority: by("priority") };
      }),

    tool("list_people", "Participants", "Shows the user a list of participants with their names and any details, or finds one person. Use it for who, which people, list, names, contact details, or anything about one person, such as whether they came, what they received" + (admin ? ", whether they paid or whether an email was sent to them." : "."),
      peopleInput(admin), async (q) => show(await peopleList(caller, await chosen(q.eventIds), q))),
    tool("list_tickets", "Support", "Shows the user a list of the support tickets they handle, with subjects and who wrote.",
      ticketsInput, async (q) => show(await ticketList(caller, q))),
    tool("event_information", "Event details", "Everything written about one event: description, who can take part, format, fee, registration dates, team size, schedule, milestones, rules, resources and announcements.",
      z.object({ eventId: z.string().describe("An ID from list_events") }), async ({ eventId }) => {
        const [event] = await chosen([eventId]);
        const [settings, milestones, schedule, resources, rules, { announcements }] = await Promise.all([
          getSettings(db, event.id), listContent(db, event.id, "milestones"), listContent(db, event.id, "schedule"), listContent(db, event.id, "resources"), listContent(db, event.id, "rules"), listOpsAnnouncements(db, user),
        ]);
        const at = (value: string | null | undefined) => (value ? formatDateTime(value) : null);
        const cut = (value: string | null | undefined) => value?.slice(0, 1500) || null;
        // What only organisers may read stays here: it is only counted.
        const here = announcements.filter((a) => !a.eventId || a.eventId === event.id);
        const open = here.filter((a) => a.visibility !== "INTERNAL" && a.status === "PUBLISHED" && Date.parse(a.publishedAt ?? "") <= Date.now());
        return {
          name: event.name, description: cut(event.description), dates: formatDays(event.date, event.endDate ?? null), from: event.startTime, to: event.endTime, venue: event.venue, status: event.status, capacity: event.capacity,
          shownInPortal: settings.isPublished, objectives: cut(settings.objectives), whoCanTakePart: cut(settings.eligibility), format: cut(settings.eventFormat),
          registrationOpens: at(settings.registrationOpensAt), registrationCloses: at(settings.registrationClosesAt), feeInRupees: settings.registrationFee, paymentDeadline: at(settings.paymentDeadline), teamSize: { from: settings.teamMin, to: settings.teamMax },
          schedule: schedule.slice(0, 60).map((s) => ({ title: s.title, starts: at(s.startAt), ends: at(s.endAt), venue: s.venue, description: cut(s.description), published: s.isPublished })),
          milestones: milestones.slice(0, 40).map((m) => ({ title: m.title, starts: at(m.startAt), ends: at(m.endAt), description: cut(m.description), published: m.isPublished })),
          rules: rules.slice(0, 40).map((r) => ({ title: r.title, content: cut(r.content), published: r.isPublished })), resources: resources.slice(0, 40).map((r) => ({ title: r.title, description: cut(r.description), published: r.isPublished })),
          announcements: open.slice(0, 15).map((a) => ({ title: a.title, content: cut(a.content), published: at(a.publishedAt) })), otherAnnouncementsNotReadHere: here.length - open.length,
        };
      }),

    ...(admin ? [
      tool("list_organisers", "Organisers", "Shows the user the admins and organisers, with their emails and the events they are assigned to.",
        z.object({ heading: z.string().max(80).describe("A short heading for the list"), eventIds }), async ({ heading, eventIds: ids }) => show(await organiserList(caller, await chosen(ids), !ids?.length, heading))),
      tool("payment_figures", "Payments", "Money in rupees for registrations with a fee, cancelled ones left out: how many people and how much are approved, waiting or rejected. Waiting includes people who haven't sent a receipt yet.",
        z.object({ eventIds }), async ({ eventIds: ids }) => {
          const { rows, wanted } = await registrations(ids);
          const figures = (list: Row[]) => {
            const of = (status: string) => {
              const those = list.filter((r) => r.payment_status === status);
              return { registrations: those.length, rupees: rupees(those.reduce((sum, r) => sum + Number(r.amount_due), 0)) };
            };
            return { approved: of("APPROVED"), waiting: of("PENDING"), rejected: of("REJECTED"), nothingToPay: list.filter((r) => r.payment_status === "NOT_REQUIRED").length };
          };
          const live = rows.filter((r) => r.registration_status !== "CANCELLED");
          return { currency: "INR", totals: figures(live), byEvent: wanted.map((e) => ({ event: e.name, ...figures(live.filter((r) => r.event_id === e.id)) })) };
        }),
      tool("account_figures", "Participant accounts", "Participants' portal accounts: how many people have none, haven't logged in or are active, and how their invitation emails stand.",
        z.object({ eventIds }), async ({ eventIds: ids }) => {
          const wanted = new Set((await chosen(ids)).map((e) => e.id));
          const people = (await listAccounts(db)).filter((a) => !ids?.length || a.registrations.some((r) => wanted.has(r.eventId)));
          const count = (test: (a: (typeof people)[number]) => boolean) => people.filter(test).length;
          return {
            people: people.length, noAccount: count((a) => a.status === "NONE"), accountButNoOwnPasswordYet: count((a) => a.status === "TEMPORARY"), active: count((a) => a.status === "ACTIVE"),
            invitations: { neverAskedFor: count((a) => a.status === "TEMPORARY" && !a.invitation), waitingToBeSent: count((a) => a.invitation?.status === "PENDING"), sent: count((a) => a.invitation?.status === "SENT"), failed: count((a) => a.invitation?.status === "FAILED"), accepted: count((a) => a.invitation?.status === "ACCEPTED") },
          };
        }),
    ] : []),
  ];
  return { tools, sources, lists, chosen };
}
