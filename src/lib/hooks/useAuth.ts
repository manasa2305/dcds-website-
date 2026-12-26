"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { ApiError, isMock } from "@/lib/api";
import { mockSession, type MockUserId } from "@/lib/api/mock/session";
import { supabase } from "@/lib/supabase/client";

export function useAuth() {
  const client = useQueryClient();
  const router = useRouter();

  const enter = () => {
    // Nothing the last person loaded may be left for the next one.
    client.clear();
    router.replace("/ops/dashboard");
  };

  return {
    signIn: async (email: string, password: string) => {
      const auth = supabase()?.auth;
      if (!auth) throw new ApiError("SERVER", "Sign-in isn't set up on this site yet.");
      const { error } = await auth.signInWithPassword({ email, password });
      if (error) {
        throw error.status === 400
          ? new ApiError("UNAUTHENTICATED", "That email and password don't match an account.")
          : new ApiError("NETWORK", "Couldn't sign in. Check the connection and try again.");
      }
      enter();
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
