"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { ApiError, isMock } from "@/lib/api";
import { portalApi as api } from "@/lib/api/portal";
import { supabase } from "@/lib/supabase/client";
import type { ContentKind } from "@/types/portal";

/** Everything here starts with "portal" or "ops-portal", so one call can mark it all as out of date. */
const own = (...rest: string[]) => ["portal", ...rest];
const ops = (...rest: string[]) => ["ops-portal", ...rest];
const soon = 30_000;
const enabled = !isMock;

export const useMe = () => useQuery({ queryKey: own("me"), queryFn: api.me, staleTime: Infinity, enabled });
export const useDashboard = () => useQuery({ queryKey: own("dashboard"), queryFn: api.dashboard, refetchInterval: 2 * soon });
export const usePortalEvents = () => useQuery({ queryKey: own("events"), queryFn: api.events });
export const usePortalEvent = (id: string) => useQuery({ queryKey: own("event", id), queryFn: () => api.event(id), refetchInterval: 2 * soon });
export const useRegistration = (id: string) => useQuery({ queryKey: own("event", id, "registration"), queryFn: () => api.registration(id), refetchInterval: 2 * soon });
export const useMyEvents = () => useQuery({ queryKey: own("my-events"), queryFn: api.myEvents });
export const usePayment = (id: string) => useQuery({ queryKey: own("event", id, "payment"), queryFn: () => api.payment(id), refetchInterval: soon });
export const useMilestones = (id: string) => useQuery({ queryKey: own("event", id, "milestones"), queryFn: () => api.milestones(id), refetchInterval: 2 * soon });
export const useSchedule = (id: string) => useQuery({ queryKey: own("event", id, "schedule"), queryFn: () => api.schedule(id), refetchInterval: 2 * soon });
export const useResources = (id: string) => useQuery({ queryKey: own("event", id, "resources"), queryFn: () => api.resources(id) });
export const useRules = (id: string) => useQuery({ queryKey: own("event", id, "rules"), queryFn: () => api.rules(id) });
export const useAnnouncements = () => useQuery({ queryKey: own("announcements"), queryFn: api.announcements, refetchInterval: soon });
export const useAnnouncement = (id: string) => useQuery({ queryKey: own("announcements", id), queryFn: () => api.announcement(id) });
export const useNotifications = () => useQuery({ queryKey: own("notifications"), queryFn: api.notifications, refetchInterval: soon, enabled });

export const usePayments = () => useQuery({ queryKey: ops("payments"), queryFn: api.payments, refetchInterval: soon, enabled });
/** Asked for again within the minute that the receipt's address works, and never kept. */
export const usePaymentDetail = (id: string) => useQuery({ queryKey: ops("payment", id), queryFn: () => api.paymentDetail(id), refetchInterval: 45_000, gcTime: 0 });
export const useOpsAnnouncements = () => useQuery({ queryKey: ops("announcements"), queryFn: api.opsAnnouncements, refetchInterval: soon, enabled });
export const usePortalSettings = (id: string) => useQuery({ queryKey: ops("settings", id), queryFn: () => api.settings(id), enabled });
export const useContent = <K extends ContentKind>(id: string, kind: K) => useQuery({ queryKey: ops("content", id, kind), queryFn: () => api.content(id, kind), enabled });

/** Sends a change, then fetches what is on screen again before calling it done. */
export function useSend<Input, Output>(send: (input: Input) => Promise<Output>) {
  const client = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: send,
    onSettled: () => Promise.all([client.invalidateQueries({ queryKey: ["portal"] }), client.invalidateQueries({ queryKey: ["ops-portal"] }), client.invalidateQueries({ queryKey: ["event"] })]),
  });
}

/** Only pages of the portal, so a link can't send someone elsewhere after signing in. */
export const safeNext = (next: string | null) => (next && /^\/portal\/[\w/-]*$/.test(next) ? next : "/portal/dashboard");

const auth = () => {
  const found = supabase()?.auth;
  if (!found) throw new ApiError("SERVER", "Sign-in isn't set up on this site yet.");
  return found;
};

export function usePortalAuth() {
  const client = useQueryClient();
  const router = useRouter();
  return {
    signIn: async (email: string, password: string, next: string) => {
      const { error } = await auth().signInWithPassword({ email, password });
      if (error) {
        if (error.code === "email_not_confirmed") throw new ApiError("FORBIDDEN", "Confirm your email first, with the link we sent you.");
        if (error.status === 429) throw new ApiError("SERVER", "Too many attempts. Wait a few minutes and try again.");
        throw error.status === 400 ? new ApiError("UNAUTHENTICATED", "That email and password don't match an account.") : new ApiError("NETWORK", "Couldn't sign in. Check the connection and try again.");
      }
      client.clear();
      router.replace(next);
    },
    signOut: async () => {
      await auth().signOut({ scope: "local" });
      client.clear();
      router.replace("/portal/login");
    },
    resend: async (email: string) => {
      const { error } = await auth().resend({ type: "signup", email, options: { emailRedirectTo: `${location.origin}/portal/login?confirmed=1` } });
      if (error) throw new ApiError("SERVER", error.status === 429 ? "An email was sent a moment ago. Wait a minute before asking for another." : "The email couldn't be sent. Try again in a moment.");
    },
    changePassword: async (email: string, current: string, password: string) => {
      const check = await auth().signInWithPassword({ email, password: current });
      if (check.error) throw check.error.status === 400 ? new ApiError("VALIDATION", "Your current password isn't right.") : new ApiError("NETWORK", "Couldn't check your password. Try again in a moment.");
      const { error } = await auth().updateUser({ password });
      if (error) throw passwordProblem(error);
    },
  };
}
export const passwordProblem = (error: { code?: string }) =>
  new ApiError("VALIDATION", error.code === "same_password" ? "Choose a password you haven't used here before." : error.code === "weak_password" ? "This password is too easy to guess. Choose another one." : "The password couldn't be changed. Try again in a moment.");
