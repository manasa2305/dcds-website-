"use client";

import { useQuery } from "@tanstack/react-query";
import { isMock } from "@/lib/api";
import { supportApi as api } from "@/lib/api/support";

/** The keys start like the other portal ones, so `useSend` refreshes these too. */
const own = (...rest: string[]) => ["portal", "support", ...rest];
const ops = (...rest: string[]) => ["ops-portal", "support", ...rest];
const soon = 30_000;
const enabled = !isMock;

export const useSupportHome = () => useQuery({ queryKey: own("home"), queryFn: api.home, enabled });
export const useTickets = () => useQuery({ queryKey: own("tickets"), queryFn: api.tickets, refetchInterval: soon, enabled });
export const useTicket = (id: string) => useQuery({ queryKey: own("ticket", id), queryFn: () => api.ticket(id), refetchInterval: soon, enabled });

export const useQueue = () => useQuery({ queryKey: ops("queue"), queryFn: api.queue, refetchInterval: soon, enabled });
export const useOpsTicket = (id: string) => useQuery({ queryKey: ops("ticket", id), queryFn: () => api.opsTicket(id), refetchInterval: soon, enabled });
export const useSupportCategories = () => useQuery({ queryKey: ops("categories"), queryFn: api.categories, enabled });
export const useSupportAgents = (wanted = true) => useQuery({ queryKey: ops("agents"), queryFn: api.agents, enabled: enabled && wanted });
export const useSupportSettings = () => useQuery({ queryKey: ops("settings"), queryFn: api.settings, enabled });
export const useSupportMetrics = () => useQuery({ queryKey: ops("metrics"), queryFn: api.metrics, enabled });
export const useSupportEmails = () => useQuery({ queryKey: ops("emails"), queryFn: api.emails, refetchInterval: soon, enabled });
