import { fromIndia, indiaDay } from "@/lib/utils/format";
import { currentSession, isSame } from "@/lib/utils/sessions";
import type { AttendanceMethod, CheckInResult, Distribution, Goodie, OpsEvent, Participant, ParticipantInput, Session, SessionUser } from "@/types";
import type { EventOpsApi } from "../contract";
import { ApiError } from "../errors";
import { createStore, type Store, type StoredEvent, type StoredGoodie } from "./data";
import { mockSession } from "./session";

/**
 * Stands in for the backend while it is being built. It applies the same rules the
 * server is expected to enforce (roles, stock, limits, duplicates), so the screens can
 * be tested against real refusals. Nothing leaves the tab, and a reload starts again.
 */
let store: Store | undefined;
const db = () => (store ??= createStore());

const newId = () => `mock-${crypto.randomUUID()}`;
const now = () => new Date().toISOString();
const sum = (list: { quantity: number }[]) => list.reduce((total, item) => total + item.quantity, 0);
const latest = <T>(list: T[], at: (item: T) => string) => [...list].sort((a, b) => at(b).localeCompare(at(a)));

/** Copies the answer, as a network would, and takes a moment about it. */
async function reply<T>(work: () => T): Promise<T> {
  await new Promise((done) => setTimeout(done, 220));
  return structuredClone(work());
}

function me(): SessionUser {
  const user = db().staff.find((person) => person.id === mockSession.get());
  if (!user) throw new ApiError("UNAUTHENTICATED", "Your session has ended. Sign in again.");
  return user;
}

function admin(): SessionUser {
  const user = me();
  if (user.role !== "ADMIN") throw new ApiError("FORBIDDEN", "Only an admin can do this.");
  return user;
}

function eventOf(eventId: string): StoredEvent {
  const user = me();
  const event = db().events.find((item) => item.id === eventId);
  if (!event) throw new ApiError("NOT_FOUND", "This event doesn't exist.");
  if (user.role !== "ADMIN" && !user.assignedEventIds.includes(eventId)) throw new ApiError("FORBIDDEN", "You aren't assigned to this event.");
  return event;
}

const peopleIn = (eventId: string) => db().participants.filter((p) => p.eventId === eventId);
const issuedIn = (eventId: string) => db().distributions.filter((d) => d.eventId === eventId);
const goodiesIn = (eventId: string) => db().goodies.filter((g) => g.eventId === eventId).map(withStock);

/** As the database works it out. */
function statusNow(event: StoredEvent): OpsEvent["status"] {
  if (event.status !== "AUTO") return event.status;
  const at = Date.now();
  if (at < +fromIndia(event.date, event.startTime)) return "UPCOMING";
  return at < +fromIndia(event.endDate ?? event.date, event.endTime) ? "LIVE" : "COMPLETED";
}

function withCounts(event: StoredEvent): OpsEvent {
  const people = peopleIn(event.id);
  return { ...event, status: statusNow(event), autoStatus: event.status === "AUTO", registeredCount: people.length, presentCount: people.filter((p) => p.attendance).length };
}

function withStock(goodie: StoredGoodie): Goodie {
  const distributed = sum(db().distributions.filter((d) => d.goodieId === goodie.id));
  return { ...goodie, distributed, remaining: goodie.totalStock - distributed };
}

function personOf(eventId: string, participantId: string): Participant {
  const person = peopleIn(eventId).find((p) => p.id === participantId);
  if (!person) throw new ApiError("NOT_FOUND", "This participant is no longer in the event.");
  return person;
}

function goodieOf(eventId: string, goodieId: string): StoredGoodie {
  const goodie = db().goodies.find((g) => g.eventId === eventId && g.id === goodieId);
  if (!goodie) throw new ApiError("NOT_FOUND", "This item is no longer in the inventory.");
  return goodie;
}

function log(eventId: string, text: string) {
  (db().activity[eventId] ??= []).unshift({ id: newId(), at: now(), text, by: me().name });
}

function record(event: StoredEvent, person: Participant, method: AttendanceMethod, session: Session = currentSession(event)): CheckInResult {
  if (person.checkIns.some((c) => isSame(c, session))) return { outcome: "ALREADY_CHECKED_IN", session, participant: person };
  const attendance = { checkedInAt: now(), method, checkedInBy: me().name };
  person.attendance ??= attendance;
  person.checkIns.push({ ...session, ...attendance });
  return { outcome: "CHECKED_IN", session, participant: person };
}

const sameRegistration = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function addPerson(event: StoredEvent, input: ParticipantInput): Participant {
  const people = peopleIn(event.id);
  if (people.some((p) => sameRegistration(p.registrationNumber, input.registrationNumber)))
    throw new ApiError("DUPLICATE", `${input.registrationNumber} is already registered for this event.`);
  if (people.length >= event.capacity) throw new ApiError("LIMIT_REACHED", `The event is full (${event.capacity} places).`);
  const highest = Math.max(0, ...people.map((p) => Number(p.code.split("-").pop()) || 0));
  const prefix = people[0]?.code.split("-")[0] ?? "NEW";
  const person: Participant = {
    ...input, id: newId(), eventId: event.id,
    code: `${prefix}-${String(highest + 1).padStart(3, "0")}`,
    attendance: null, checkIns: [],
  };
  db().participants.push(person);
  return person;
}

const records = (eventId: string) =>
  latest(
    peopleIn(eventId).flatMap((p) =>
      p.checkIns.map((c) => ({ ...c, id: `att-${p.id}-${c.day}-${c.slot}`, participantId: p.id, participantName: p.name, participantCode: p.code })),
    ),
    (r) => r.checkedInAt,
  );

const issuedByRequest = new Map<string, Distribution>();

/** The demo has no portal to show a pass, so a QR code of someone's participant ID stands in for it. */
function passHolder(eventId: string, token: string): Participant | { outcome: "INVALID"; reason: "UNKNOWN_CODE" | "WRONG_EVENT" } {
  const person = db().participants.find((p) => p.code === token);
  if (!person) return { outcome: "INVALID", reason: "UNKNOWN_CODE" };
  return person.eventId === eventId ? person : { outcome: "INVALID", reason: "WRONG_EVENT" };
}

export const mockApi: EventOpsApi = {
  getSession: () => reply(me),

  listEvents: () =>
    reply(() => {
      const user = me();
      return db().events.filter((e) => user.role === "ADMIN" || user.assignedEventIds.includes(e.id)).map(withCounts);
    }),
  getEvent: (id) => reply(() => withCounts(eventOf(id))),
  createEvent: (input) =>
    reply(() => {
      admin();
      const event = { eveningFrom: "14:00", ...input, endDate: input.endDate ?? null, id: newId() };
      db().events.push(event);
      log(event.id, "Event created");
      return withCounts(event);
    }),
  updateEvent: (id, input) =>
    reply(() => {
      admin();
      const event = Object.assign(eventOf(id), input);
      log(id, "Event details changed");
      return withCounts(event);
    }),

  listParticipants: (id) => reply(() => peopleIn(eventOf(id).id)),
  createParticipant: (id, input) =>
    reply(() => {
      admin();
      const person = addPerson(eventOf(id), input);
      log(id, `${person.name} added`);
      return person;
    }),
  updateParticipant: (id, participantId, input) =>
    reply(() => {
      admin();
      eventOf(id);
      const person = personOf(id, participantId);
      if (peopleIn(id).some((p) => p !== person && sameRegistration(p.registrationNumber, input.registrationNumber)))
        throw new ApiError("DUPLICATE", `${input.registrationNumber} is already registered for this event.`);
      return Object.assign(person, input);
    }),
  deleteParticipant: (id, participantId) =>
    reply(() => {
      admin();
      eventOf(id);
      const person = personOf(id, participantId);
      if (issuedIn(id).some((d) => d.participantId === participantId))
        throw new ApiError("VALIDATION", `${person.name} has received goodies, so the record is kept to match the stock count.`);
      db().participants = db().participants.filter((p) => p !== person);
      log(id, `${person.name} removed`);
    }),
  importParticipants: (id, rows) =>
    reply(() => {
      admin();
      const event = eventOf(id);
      const skipped: { registrationNumber: string; reason: string }[] = [];
      let imported = 0;
      for (const row of rows) {
        try {
          addPerson(event, row);
          imported++;
        } catch (error) {
          if (!(error instanceof ApiError)) throw error;
          skipped.push({ registrationNumber: row.registrationNumber, reason: error.message });
        }
      }
      if (imported) log(id, `${imported} participants imported`);
      return { imported, skipped };
    }),

  listAttendance: (id) => reply(() => records(eventOf(id).id)),
  checkIn: (id, participantId, session) =>
    reply(() => record(eventOf(id), personOf(id, participantId), "MANUAL", session)),
  scan: (id, token, session) =>
    reply((): CheckInResult => {
      const event = eventOf(id);
      const found = passHolder(id, token);
      return "outcome" in found ? found : record(event, found, "QR", session);
    }),

  listGoodies: (id) => reply(() => goodiesIn(eventOf(id).id)),
  createGoodie: (id, input) =>
    reply(() => {
      admin();
      eventOf(id);
      const goodie = { ...input, id: newId(), eventId: id, totalStock: input.initialStock };
      db().goodies.push(goodie);
      log(id, `${goodie.name} added to the inventory`);
      return withStock(goodie);
    }),
  updateGoodie: (id, goodieId, input) =>
    reply(() => {
      admin();
      eventOf(id);
      return withStock(Object.assign(goodieOf(id, goodieId), input));
    }),
  addStock: (id, goodieId, quantity) =>
    reply(() => {
      admin();
      eventOf(id);
      const goodie = goodieOf(id, goodieId);
      goodie.totalStock += quantity;
      log(id, `${quantity} added to ${goodie.name}`);
      return withStock(goodie);
    }),
  issueGoodie: (id, input) =>
    reply(() => {
      eventOf(id);
      const repeat = issuedByRequest.get(input.requestId);
      if (repeat) return repeat;
      const user = me();
      const person = personOf(id, input.participantId);
      const goodie = withStock(goodieOf(id, input.goodieId));
      if (user.role !== "ADMIN" && !goodie.staffCanIssue) throw new ApiError("FORBIDDEN", `Only an admin can issue ${goodie.name}.`);
      if (input.quantity > goodie.remaining) throw new ApiError("OUT_OF_STOCK", `Only ${goodie.remaining} of ${goodie.name} left.`);
      const had = sum(issuedIn(id).filter((d) => d.participantId === person.id && d.goodieId === goodie.id));
      if (had + input.quantity > goodie.maxPerParticipant)
        throw new ApiError("LIMIT_REACHED", `${person.name} has already received ${had} of ${goodie.maxPerParticipant} allowed.`);
      const issued: Distribution = {
        id: newId(), eventId: id,
        participantId: person.id, participantName: person.name, participantCode: person.code,
        goodieId: goodie.id, goodieName: goodie.name,
        quantity: input.quantity, issuedBy: user.name, issuedAt: now(),
      };
      db().distributions.push(issued);
      issuedByRequest.set(input.requestId, issued);
      return issued;
    }),
  scanGoodie: async (id, { token, ...rest }) => {
    const found = passHolder(id, token);
    if ("outcome" in found) return reply(() => found);
    return { outcome: "ISSUED", distribution: await mockApi.issueGoodie(id, { ...rest, participantId: found.id, quantity: 1 }), present: records(id).some((a) => a.participantId === found.id) };
  },
  listDistributions: (id) => reply(() => latest(issuedIn(eventOf(id).id), (d) => d.issuedAt)),

  getDashboardStats: (id) =>
    reply(() => {
      const { registeredCount, presentCount } = withCounts(eventOf(id));
      const goodies = goodiesIn(id);
      const attendance = records(id);
      const buckets = new Map<number, number>();
      const step = 15 * 60_000;
      for (const { checkedInAt } of attendance) {
        const at = Math.floor(+new Date(checkedInAt) / step) * step;
        buckets.set(at, (buckets.get(at) ?? 0) + 1);
      }
      const total = (key: "totalStock" | "distributed" | "remaining") => goodies.reduce((n, g) => n + g[key], 0);
      return {
        eventId: id,
        totalParticipants: registeredCount, present: presentCount, absent: registeredCount - presentCount,
        totalStock: total("totalStock"), distributed: total("distributed"), remaining: total("remaining"),
        checkInsOverTime: [...buckets].sort(([a], [b]) => a - b).map(([at, count]) => ({ at: new Date(at).toISOString(), count })),
        goodies: goodies.map((g) => ({ goodieId: g.id, name: g.name, distributed: g.distributed, remaining: g.remaining })),
        recentCheckIns: attendance.slice(0, 6),
        recentDistributions: latest(issuedIn(id), (d) => d.issuedAt).slice(0, 6),
        activity: (db().activity[id] ?? []).slice(0, 6),
      };
    }),
  getReport: (id, filter) =>
    reply(() => {
      admin();
      eventOf(id);
      const onDay = (at: string) => !filter.date || indiaDay(at) === filter.date;
      const people = peopleIn(id).map((p) => {
        const checkIns = p.checkIns.filter((c) => onDay(c.checkedInAt));
        return { ...p, checkIns, attendance: checkIns[0] ?? null };
      });
      const present = people.filter((p) => p.attendance).length;
      const issued = issuedIn(id).filter((d) => onDay(d.issuedAt) && (!filter.goodieId || d.goodieId === filter.goodieId));
      const byPerson = Map.groupBy(issued, (d) => d.participantId);
      const rows = people
        .filter((p) => !filter.attendance || (filter.attendance === "PRESENT") === Boolean(p.attendance))
        .map((p) => {
          const theirs = byPerson.get(p.id) ?? [];
          const goodies = [...Map.groupBy(theirs, (d) => d.goodieId).values()].map((list) => ({
            goodieId: list[0]!.goodieId, name: list[0]!.goodieName, quantity: sum(list),
          }));
          return {
            participantId: p.id, participantCode: p.code, participantName: p.name,
            registrationNumber: p.registrationNumber, college: p.college,
            present: Boolean(p.attendance), checkedInAt: p.attendance?.checkedInAt ?? null, checkIns: p.checkIns,
            goodies, totalQuantity: sum(theirs),
          };
        });
      return {
        eventId: id,
        totals: {
          totalParticipants: people.length, present, absent: people.length - present,
          goodiesIssued: rows.reduce((n, r) => n + r.totalQuantity, 0),
          remainingInventory: goodiesIn(id).filter((g) => !filter.goodieId || g.id === filter.goodieId).reduce((n, g) => n + g.remaining, 0),
        },
        rows,
      };
    }),

  listStaff: () => reply(() => (admin(), db().staff)),
  createStaff: (input) =>
    reply(() => {
      admin();
      if (db().staff.some((p) => sameRegistration(p.email, input.email))) throw new ApiError("DUPLICATE", `${input.email} already has an account.`);
      const person = { ...input, id: newId() };
      db().staff.push(person);
      return person;
    }),
  updateStaff: (id, input) =>
    reply(() => {
      admin();
      const person = db().staff.find((p) => p.id === id);
      if (!person) throw new ApiError("NOT_FOUND", "This person no longer has an account.");
      if (id === mockSession.get() && input.role !== "ADMIN") throw new ApiError("VALIDATION", "You can't remove your own admin access.");
      return Object.assign(person, input);
    }),
};
