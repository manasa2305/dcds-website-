const zone = "Asia/Kolkata";
const make = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-IN", { timeZone: zone, ...options });

const dateLong = make({ day: "numeric", month: "long", year: "numeric" });
const dateTime = make({ day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const timeOnly = make({ hour: "numeric", minute: "2-digit" });
const isoDay = new Intl.DateTimeFormat("en-CA", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit" });
const number = new Intl.NumberFormat("en-IN");

/** All times are shown in India, whatever the device is set to. */
export const fromIndia = (day: string, clock: string) => new Date(`${day}T${clock}:00+05:30`);
/** "2027-01-20": the day in India on which an instant falls. */
export const indiaDay = (at: string | Date) => isoDay.format(new Date(at));
/** Today in India, or some days from it. */
export const today = (offset = 0) => indiaDay(new Date(Date.now() + offset * 86_400_000));

export const formatDay = (day: string) => dateLong.format(fromIndia(day, "12:00"));
export const formatDateTime = (at: string) => dateTime.format(new Date(at));
export const formatTime = (at: string) => timeOnly.format(new Date(at));
/** "14:00" to "2:00 pm" */
export const formatClock = (clock: string) => timeOnly.format(fromIndia("2027-01-01", clock));

export const formatNumber = (value: number) => number.format(value);
/** Whole percent. Never rounds up to 100 or down to 0 unless it is exactly that. */
export function percent(part: number, whole: number) {
  if (whole <= 0 || part <= 0) return 0;
  if (part >= whole) return 100;
  return Math.min(99, Math.max(1, Math.round((part / whole) * 100)));
}
export const plural = (count: number, one: string, many = `${one}s`) => `${formatNumber(count)} ${count === 1 ? one : many}`;
