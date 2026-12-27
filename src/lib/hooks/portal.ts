"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ApiError, isMock } from "@/lib/api";
import { portalApi as api } from "@/lib/api/portal";
import { supabase } from "@/lib/supabase/client";
import type { ContentKind } from "@/types/portal";

/** Everything here starts with "portal" or "ops-portal", so one call can mark it all as out of date. */
const own = (...rest: string[]) => ["portal", ...rest];
const ops = (...rest: string[]) => ["ops-portal", ...rest];
const soon = 30_000;
const enabled = !isMock;

export const useMe = (wanted = true) => useQuery({ queryKey: own("me"), queryFn: api.me, staleTime: Infinity, enabled: enabled && wanted });
/** What anyone can see. Kept apart from "portal", because it never depends on who is asking. */
export const usePublicEvents = () => useQuery({ queryKey: ["public", "events"], queryFn: api.publicEvents, refetchInterval: 2 * soon, enabled });
export const usePublicEvent = (id: string) => useQuery({ queryKey: ["public", "event", id], queryFn: () => api.publicEvent(id), refetchInterval: 2 * soon, enabled });
export const useDashboard = () => useQuery({ queryKey: own("dashboard"), queryFn: api.dashboard, refetchInterval: 2 * soon });
export const usePortalEvent = (id: string) => useQuery({ queryKey: own("event", id), queryFn: () => api.event(id), refetchInterval: 2 * soon });
export const useMyEvents = (wanted = true) => useQuery({ queryKey: own("my-events"), queryFn: api.myEvents, refetchInterval: 2 * soon, enabled: enabled && wanted });
export const usePayment = (id: string) => useQuery({ queryKey: own("event", id, "payment"), queryFn: () => api.payment(id), refetchInterval: soon });
/** Asked for again whenever the last one is about to run out, while the page is on screen. Never kept. */
export const usePass = (id: string) => useQuery({ queryKey: own("pass", id), queryFn: () => api.pass(id), refetchInterval: (query) => query.state.data ? query.state.data.refreshInMs + 150 : 3000, refetchOnWindowFocus: "always", staleTime: 0, gcTime: 0 });
export const useMilestones = (id: string) => useQuery({ queryKey: own("event", id, "milestones"), queryFn: () => api.milestones(id), refetchInterval: 2 * soon });
export const useSchedule = (id: string) => useQuery({ queryKey: own("event", id, "schedule"), queryFn: () => api.schedule(id), refetchInterval: 2 * soon });
export const useResources = (id: string) => useQuery({ queryKey: own("event", id, "resources"), queryFn: () => api.resources(id) });
export const useRules = (id: string) => useQuery({ queryKey: own("event", id, "rules"), queryFn: () => api.rules(id) });
export const useAnnouncements = () => useQuery({ queryKey: own("announcements"), queryFn: api.announcements, refetchInterval: soon });
export const useAnnouncement = (id: string) => useQuery({ queryKey: own("announcements", id), queryFn: () => api.announcement(id) });
export const useNotifications = () => useQuery({ queryKey: own("notifications"), queryFn: api.notifications, refetchInterval: soon, enabled });

export const useAccounts = () => useQuery({ queryKey: ["ops-portal", "accounts"], queryFn: api.accounts, enabled });
export const useInvitationSetup = () => useQuery({ queryKey: ops("invitation-setup"), queryFn: api.invitationSetup, enabled });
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

/** Whether this browser has a session. Undefined until it is known. Says nothing about whose it is. */
export function useSignedIn(): boolean | undefined {
  const [signedIn, setSignedIn] = useState<boolean>();
  useEffect(() => {
    const found = supabase()?.auth;
    void (found?.getSession() ?? Promise.resolve(undefined)).then((answer) => setSignedIn(Boolean(answer?.data.session)));
    const watch = found?.onAuthStateChange((_event, session) => setSignedIn(Boolean(session)));
    return () => watch?.data.subscription.unsubscribe();
  }, []);
  return signedIn;
}

export function usePortalAuth() {
  const client = useQueryClient();
  return {
    signOut: async () => {
      await auth().signOut({ scope: "local" });
      // A full load, so nothing of theirs stays in memory for the next person at this computer.
      location.replace("/");
    },
    /** In place of the temporary one they have just signed in with. The database sees the change and lets them in. */
    replaceTemporaryPassword: async (password: string) => {
      const { error } = await auth().updateUser({ password });
      if (error) throw passwordProblem(error);
      await client.resetQueries({ queryKey: ["portal"] });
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
