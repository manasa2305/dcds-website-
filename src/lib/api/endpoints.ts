import type { ReportFilter } from "@/types";

const e = encodeURIComponent;
const event = (eventId: string) => `/api/events/${e(eventId)}`;

/** Listed in the project brief. */
export const agreed = {
  events: "/api/events",
  event,
  participants: (eventId: string) => `${event(eventId)}/participants`,
  attendance: (eventId: string) => `${event(eventId)}/attendance`,
  checkIn: (eventId: string) => `${event(eventId)}/attendance/check-in`,
  scan: (eventId: string) => `${event(eventId)}/attendance/scan`,
  syncScans: (eventId: string) => `${event(eventId)}/attendance/sync`,
  offlineRoster: (eventId: string) => `${event(eventId)}/attendance/sync`,
  insights: (eventId: string) => `${event(eventId)}/insights`,
  registrationQr: (registrationId: string) => `/api/registrations/${e(registrationId)}/qr`,
  goodies: (eventId: string) => `${event(eventId)}/goodies`,
  issue: (eventId: string) => `${event(eventId)}/goodies/issue`,
  report: (eventId: string, filter: ReportFilter) => {
    const query = new URLSearchParams(Object.entries(filter).filter((entry): entry is [string, string] => Boolean(entry[1])));
    return `${event(eventId)}/reports${query.size ? `?${query}` : ""}`;
  },
  dashboardStats: (eventId: string) => `/api/dashboard/stats?eventId=${e(eventId)}`,
};

/**
 * PROPOSED. The screens need these but the brief does not list them, so nothing here
 * is settled until Person 2 agrees. Until then live mode says the server does not
 * support the action. Editing an event is also proposed: PATCH on `agreed.event`.
 */
export const proposed = {
  session: "/api/session",
  participant: (eventId: string, participantId: string) => `${agreed.participants(eventId)}/${e(participantId)}`,
  importParticipants: (eventId: string) => `${agreed.participants(eventId)}/import`,
  goodie: (eventId: string, goodieId: string) => `${agreed.goodies(eventId)}/${e(goodieId)}`,
  goodieStock: (eventId: string, goodieId: string) => `${agreed.goodies(eventId)}/${e(goodieId)}/stock`,
  distributions: (eventId: string) => `${event(eventId)}/distributions`,
  staff: "/api/staff",
  staffMember: (staffId: string) => `/api/staff/${e(staffId)}`,
};
