import { fromIndia, today } from "@/lib/utils/format";
import type { Activity, Distribution, EventInput, Goodie, OpsEvent, Participant, StaffMember } from "@/types";

/**
 * MOCK DATA. Every person, number and event below is invented. It is only loaded in
 * mock mode, where a banner says so on every page. Dates are relative to today, so
 * there is always one event in progress.
 */

export type StoredEvent = Omit<OpsEvent, "registeredCount" | "presentCount" | "status" | "autoStatus"> & Pick<EventInput, "status">;
export type StoredGoodie = Omit<Goodie, "distributed" | "remaining">;
export type Store = {
  events: StoredEvent[];
  participants: Participant[];
  goodies: StoredGoodie[];
  distributions: Distribution[];
  activity: Record<string, Activity[]>;
  staff: StaffMember[];
};

/** Small seeded generator (mulberry32), so the same people appear every time. */
function random(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const first = "Aarav Aditi Akash Ananya Arjun Bhavya Charan Deepa Dhruv Divya Farhan Gayatri Harini Ishaan Janani Karthik Kavya Lakshmi Manoj Meera Nikhil Nithya Pooja Pranav Priya Rahul Riya Rohan Sanjana Sneha Surya Tanvi Varun Vidya Vikram Yash Zara Imran Joel Maria".split(" ");
const last = "Anand Balaji Chandran Das Fernandes George Gupta Iyer Jain Joshi Khan Krishnan Kumar Menon Mehta Nair Patel Pillai Prasad Raj Raman Rao Reddy Shah Sharma Singh Srinivasan Subramanian Thomas Varma".split(" ");
const colleges = ["Mock College A", "Mock College B", "Mock Institute of Technology", "Mock University"];
const organisers = ["Demo Admin", "Demo Organiser One", "Demo Organiser Two"];

const pick = <T>(list: readonly T[], at: number) => list[Math.floor(at * list.length)] as T;

const events: StoredEvent[] = [
  { id: "mock-ctf", name: "Mock CTF Night", description: "Sample event. Jeopardy-style capture the flag for teams of three.", date: today(0), endDate: null, startTime: "09:00", endTime: "18:00", eveningFrom: "14:00", venue: "Sample Auditorium", capacity: 350, status: "LIVE" },
  { id: "mock-forensics", name: "Mock Forensics Workshop", description: "Sample event. Recovering and reading evidence from a disk image.", date: today(9), endDate: null, startTime: "10:00", endTime: "16:30", eveningFrom: "14:00", venue: "Sample Lab 3", capacity: 200, status: "UPCOMING" },
  { id: "mock-awareness", name: "Mock Security Awareness Day", description: "Sample event. Talks and clinics on everyday security.", date: today(-24), endDate: null, startTime: "09:30", endTime: "17:00", eveningFrom: "14:00", venue: "Sample Main Hall", capacity: 300, status: "COMPLETED" },
  { id: "mock-draft", name: "Mock Red Team Meetup", description: "Sample event with nothing in it yet.", date: today(40), endDate: null, startTime: "14:00", endTime: "17:00", eveningFrom: "14:00", venue: "To be decided", capacity: 80, status: "DRAFT" },
];

/** [event, prefix, participants, share present, first check-in] */
const plans: [string, string, number, number, string][] = [
  ["mock-ctf", "CTF", 320, 0.68, "08:30"],
  ["mock-forensics", "FOR", 164, 0, "09:30"],
  ["mock-awareness", "SAD", 248, 0.84, "09:00"],
];

/** [name, description, stock, limit, low at, staff can issue, share of present people who have one] */
const items: [string, string, number, number, number, boolean, number][] = [
  ["T-shirt", "Black, DSCS mark on the chest", 260, 1, 60, true, 0.94],
  ["Notebook", "A5, dotted", 300, 1, 40, true, 0.7],
  ["Pen", "Black gel", 600, 2, 80, true, 0.82],
  ["ID card", "Printed, with lanyard", 340, 1, 30, true, 0.97],
  ["Goodie kit", "Tote, stickers and a bottle, for finalists", 40, 1, 10, false, 0.1],
];

export function createStore(): Store {
  const next = random(2027);
  const store: Store = { events: structuredClone(events), participants: [], goodies: [], distributions: [], activity: {}, staff: [] };

  for (const [eventId, prefix, size, share, opens] of plans) {
    const event = events.find((item) => item.id === eventId) as StoredEvent;
    // Doors opened at least four hours ago for the event in progress, so nothing is dated in the future.
    const open = event.status === "LIVE" ? Math.min(+fromIndia(event.date, opens), Date.now() - 4 * 3_600_000) : +fromIndia(event.date, opens);

    const goodies = items.map(([name, description, stock, max, low, staffCanIssue], i): StoredGoodie => ({
      id: `${eventId}-g${i + 1}`, eventId, name, description,
      initialStock: stock, totalStock: stock, maxPerParticipant: max, lowStockAt: low, staffCanIssue,
    }));
    store.goodies.push(...goodies);

    for (let n = 1; n <= size; n++) {
      const name = `${pick(first, next())} ${pick(last, next())}`;
      const code = `${prefix}-${String(n).padStart(3, "0")}`;
      const present = next() < share;
      // Two draws averaged: arrivals bunch up around the start instead of being even.
      const at = open + ((next() + next()) / 2) * 3 * 3_600_000;
      const by = pick(organisers, next());
      const person: Participant = {
        id: `${eventId}-p${n}`, eventId, code, name,
        registrationNumber: `MOCK${prefix}${String(1000 + n)}`,
        email: `${name.toLowerCase().replace(" ", ".")}.${n}@example.com`,
        phone: `00000 ${String(10000 + n)}`,
        college: pick(colleges, next()),
        attendance: null, checkIns: [],
      };
      if (present) {
        person.attendance = { checkedInAt: new Date(at).toISOString(), method: next() < 0.75 ? "QR" : "MANUAL", checkedInBy: by };
        person.checkIns = [{ day: 1, slot: "MORNING", ...person.attendance }];
      }
      store.participants.push(person);
      if (!present) continue;
      goodies.forEach((goodie, i) => {
        if (next() >= (items[i]?.[6] ?? 0)) return;
        store.distributions.push({
          id: `${person.id}-d${i + 1}`, eventId,
          participantId: person.id, participantName: name, participantCode: code,
          goodieId: goodie.id, goodieName: goodie.name,
          quantity: goodie.maxPerParticipant > 1 && next() < 0.4 ? 2 : 1,
          issuedBy: by, issuedAt: new Date(at + (2 + next() * 25) * 60_000).toISOString(),
        });
      });
    }

    store.activity[eventId] = [
      { id: `${eventId}-a3`, at: new Date(open - 40 * 60_000).toISOString(), text: "Inventory counted and entered", by: "Demo Admin" },
      { id: `${eventId}-a2`, at: new Date(open - 26 * 3_600_000).toISOString(), text: `${size} participants imported`, by: "Demo Admin" },
      { id: `${eventId}-a1`, at: new Date(open - 15 * 86_400_000).toISOString(), text: "Event created", by: "Demo Admin" },
    ];
  }

  store.staff = [
    { id: "mock-admin", name: "Demo Admin", email: "admin@example.com", role: "ADMIN", assignedEventIds: [] },
    { id: "mock-staff-1", name: "Demo Organiser One", email: "organiser.one@example.com", role: "STAFF", assignedEventIds: ["mock-ctf", "mock-forensics"] },
    { id: "mock-staff-2", name: "Demo Organiser Two", email: "organiser.two@example.com", role: "STAFF", assignedEventIds: ["mock-ctf"] },
  ];
  return store;
}
