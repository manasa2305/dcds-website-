"use client";

import { useQuery } from "@tanstack/react-query";
import { getApi, isMock } from "@/lib/api";
import type { ReportFilter } from "@/types";

/** Everything about one event sits under its id, so two events can never share a cached answer. */
export const keys = {
  session: ["session"],
  events: ["events"],
  staff: ["staff"],
  event: (id: string) => ["event", id],
  participants: (id: string) => ["event", id, "participants"],
  attendance: (id: string) => ["event", id, "attendance"],
  goodies: (id: string) => ["event", id, "goodies"],
  distributions: (id: string) => ["event", id, "distributions"],
  stats: (id: string) => ["event", id, "stats"],
  report: (id: string, filter: ReportFilter) => ["event", id, "report", filter],
};

/** Several desks work at once, so live screens look again for what the others have done. */
const refetchInterval = isMock ? (false as const) : 15_000;
/** Events open and close by themselves, so a page left open has to notice. */
const aMinute = isMock ? (false as const) : 60_000;

export const useSession = () => useQuery({ queryKey: keys.session, queryFn: async () => (await getApi()).getSession(), staleTime: Infinity });
export const useEvents = () => useQuery({ queryKey: keys.events, queryFn: async () => (await getApi()).listEvents(), refetchInterval: aMinute });
export const useEvent = (id: string) => useQuery({ queryKey: [...keys.event(id), "details"], queryFn: async () => (await getApi()).getEvent(id), refetchInterval: aMinute });
export const useParticipants = (id: string) =>
  useQuery({ queryKey: keys.participants(id), queryFn: async () => (await getApi()).listParticipants(id), refetchInterval });
export const useAttendance = (id: string) =>
  useQuery({ queryKey: keys.attendance(id), queryFn: async () => (await getApi()).listAttendance(id), refetchInterval });
export const useGoodies = (id: string) =>
  useQuery({ queryKey: keys.goodies(id), queryFn: async () => (await getApi()).listGoodies(id), refetchInterval });
export const useDistributions = (id: string) =>
  useQuery({ queryKey: keys.distributions(id), queryFn: async () => (await getApi()).listDistributions(id), refetchInterval });
export const useDashboardStats = (id: string) =>
  useQuery({ queryKey: keys.stats(id), queryFn: async () => (await getApi()).getDashboardStats(id), refetchInterval });
export const useReport = (id: string, filter: ReportFilter) =>
  useQuery({ queryKey: keys.report(id, filter), queryFn: async () => (await getApi()).getReport(id, filter) });
export const useStaff = () => useQuery({ queryKey: keys.staff, queryFn: async () => (await getApi()).listStaff() });
