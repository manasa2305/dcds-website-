"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { ApiError, getApi, isMock } from "@/lib/api";
import { mockSession, type MockUserId } from "@/lib/api/mock/session";
import { portalApi } from "@/lib/api/portal";
import { supabase } from "@/lib/supabase/client";

export function useAuth() {
  const client = useQueryClient();
  const router = useRouter();

  const enter = (page = "/ops/dashboard") => {
    // Nothing the last person loaded may be left for the next one.
    client.clear();
    router.replace(page);
  };

  /** Leaves nobody signed in on a page that isn't for them. */
  const refuse = async (message: string): Promise<never> => {
    await supabase()?.auth.signOut({ scope: "local" });
    throw new ApiError("FORBIDDEN", message);
  };
  const isRefusal = (problem: unknown): problem is ApiError => problem instanceof ApiError && problem.code === "FORBIDDEN";

  return {
    /**
     * Each side has its own page, and the server says from the account's role whether it is the right one.
     * `next` is for participants. Organisers always start at their dashboard.
     */
    signIn: async (side: "participant" | "organiser", email: string, password: string, next: string) => {
      const auth = supabase()?.auth;
      if (!auth) throw new ApiError("SERVER", "Sign-in isn't set up on this site yet.");
      const { error } = await auth.signInWithPassword({ email, password });
      if (error) {
        if (error.status === 429) throw new ApiError("SERVER", "Too many attempts. Wait a few minutes and try again.");
        throw error.status === 400
          ? new ApiError("UNAUTHENTICATED", "That email and password don't match an account.")
          : new ApiError("NETWORK", "Couldn't sign in. Check the connection and try again.");
      }
      // Anything but a refusal, such as a server that is out of reach, is for the page they go to: it says why and tries again.
      if (side === "participant") {
        await portalApi.me().catch((problem: unknown) => (isRefusal(problem) ? refuse(problem.message) : undefined));
        enter(next);
      } else {
        await (await getApi()).getSession().catch((problem: unknown) => (isRefusal(problem) ? refuse("This account is for the participant portal. Use the participant login.") : undefined));
        enter();
      }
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
