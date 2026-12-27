import type { Session } from "@/types";
import { fromIndia, today } from "./format";

/** The days of an event, however it is called where it comes from. No last day means it takes one. */
type Days = { date: string; endDate: string | null };

export const daysOf = ({ date, endDate }: Days) => (endDate && endDate > date ? Math.round((+fromIndia(endDate, "12:00") - +fromIndia(date, "12:00")) / 86_400_000) + 1 : 1);
export const isSeveral = (event: Days) => daysOf(event) > 1;

/** Every time attendance is taken: once at an event of one day, otherwise each morning and evening. */
export const sessionsOf = (event: Days): Session[] =>
  isSeveral(event) ? Array.from({ length: daysOf(event) }, (_, i) => (["MORNING", "EVENING"] as const).map((slot) => ({ day: i + 1, slot }))).flat() : [{ day: 1, slot: "MORNING" }];

export const sessionName = ({ day, slot }: Session) => `Day ${day} ${slot.toLowerCase()}`;
export const sessionKey = ({ day, slot }: Session) => `${day}-${slot}`;
export const isSame = (a: Session, b: Session) => a.day === b.day && a.slot === b.slot;

/** The one it is time for. The database decides the same way (private.session_at) when none is named. */
export function currentSession(event: Days & { eveningFrom: string }): Session {
  const days = daysOf(event);
  if (days === 1) return { day: 1, slot: "MORNING" };
  const now = today();
  const day = Math.min(days, Math.max(1, daysOf({ date: event.date, endDate: now })));
  const evening = now > event.endDate! || (now >= event.date && Date.now() >= +fromIndia(now, event.eveningFrom));
  return { day, slot: evening ? "EVENING" : "MORNING" };
}
/** Those that could have been attended by now, so a missed one can be added and a later one can't be taken early. */
export const openSessions = (event: Days & { eveningFrom: string }) => sessionsOf(event).filter(({ day }) => day <= Math.max(1, currentSession(event).day));
