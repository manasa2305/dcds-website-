"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { ApiError, isMock } from "@/lib/api";
import { useSession } from "@/lib/hooks/queries";
import type { SessionUser } from "@/types";
import { Mark } from "../brand/Mark";
import { ButtonLink } from "../ui/Button";
import { PageHeader } from "../ui/Card";
import { Failed } from "../ui/States";
import { Sidebar } from "./Sidebar";
import { Topbar } from "./Topbar";
import { mayOpen } from "./nav";

const UserContext = createContext<SessionUser | null>(null);

/** The person signed in. Only for components inside the shell. */
export function useUser(): SessionUser {
  const user = useContext(UserContext);
  if (!user) throw new Error("useUser needs OpsShell above it");
  return user;
}

export function MockBanner() {
  if (!isMock) return null;
  return (
    <p className="bg-carbon px-4 py-2 text-center text-sm text-white">
      <strong className="font-semibold">Demo data.</strong> These people and events are invented. Changes stay in this tab until you reload.
    </p>
  );
}

export function OpsShell({ children }: { children: ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const path = usePathname();
  const signedOut = session.error instanceof ApiError && session.error.code === "UNAUTHENTICATED";
  // Only a participant account is refused here. They have a portal of their own.
  const elsewhere = session.error instanceof ApiError && session.error.code === "FORBIDDEN";
  useEffect(() => {
    if (signedOut) router.replace("/ops/login");
    if (elsewhere) router.replace("/portal/dashboard");
  }, [signedOut, elsewhere, router]);

  if (!session.data) {
    return (
      <main className="grid min-h-dvh place-items-center">
        {session.error && !signedOut && !elsewhere ? (
          <Failed error={session.error} retry={() => void session.refetch()} />
        ) : (
          <div role="status"><Mark className="h-20 w-auto animate-pulse" /><span className="sr-only">Loading</span></div>
        )}
      </main>
    );
  }

  const user = session.data;
  return (
    <UserContext value={user}>
      <a href="#main" className="sr-only z-50 bg-white p-3 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <div className="flex min-h-dvh">
        <Sidebar user={user} />
        <div className="flex min-w-0 flex-1 flex-col">
          <MockBanner />
          <Topbar user={user} />
          <main id="main" className="mx-auto w-full max-w-[1480px] flex-1 px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
            {mayOpen(user, path) ? children : (
              <PageHeader title="This page is for admins" lead="Your account can check people in and hand out goodies at the events you're assigned to.">
                <ButtonLink href="/ops/attendance">Go to attendance</ButtonLink>
              </PageHeader>
            )}
          </main>
        </div>
      </div>
    </UserContext>
  );
}
