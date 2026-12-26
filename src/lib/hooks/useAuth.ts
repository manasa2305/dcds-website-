"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { ApiError, getApi, isMock } from "@/lib/api";
import { mockSession, type MockUserId } from "@/lib/api/mock/session";
import { supabase } from "@/lib/supabase/client";

export function useAuth() {
  const client = useQueryClient();
  const router = useRouter();

  const enter = (page = "/ops/dashboard") => {
    // Nothing the last person loaded may be left for the next one.
    client.clear();
    router.replace(page);
  };

  // The account's own role decides where to go, whatever was chosen on the sign-in page.
  const enterByRole = async (next: string) => {
    const participant = await (await getApi()).getSession().then(() => false, (problem: unknown) => {
      if (problem instanceof ApiError && problem.code === "FORBIDDEN") return true;
      throw problem;
    });
    enter(participant ? next : undefined);
  };

  return {
    /** Takes someone who is still signed in to their dashboard. Does nothing for anyone else. */
    resume: async (next: string) => {
      const session = (await supabase()?.auth.getSession())?.data.session;
      // If the session has ended or the server can't be reached, the form is there to try again.
      if (session) await enterByRole(next).catch(() => undefined);
    },
    /** `next` is for participants. Organisers always start at their dashboard. */
    signIn: async (email: string, password: string, next: string) => {
      const auth = supabase()?.auth;
      if (!auth) throw new ApiError("SERVER", "Sign-in isn't set up on this site yet.");
      const { error } = await auth.signInWithPassword({ email, password });
      if (error) {
        if (error.code === "email_not_confirmed") throw new ApiError("FORBIDDEN", "Confirm your email first, with the link we sent you.");
        if (error.status === 429) throw new ApiError("SERVER", "Too many attempts. Wait a few minutes and try again.");
        throw error.status === 400
          ? new ApiError("UNAUTHENTICATED", "That email and password don't match an account.")
          : new ApiError("NETWORK", "Couldn't sign in. Check the connection and try again.");
      }
      // They are signed in by now, so if the role can't be read, let the dashboard open and say why.
      await enterByRole(next).catch(() => enter());
    },
    signInToDemo: (id: MockUserId) => {
      mockSession.start(id);
      enter();
    },
    signOut: async () => {
      if (isMock) mockSession.end();
      else await supabase()?.auth.signOut({ scope: "local" });
      client.clear();
      router.replace("/ops/login");
    },
  };
}
