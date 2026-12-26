"use client";

import { Bell, LogOut, Menu, UserRound, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { ApiError, isMock } from "@/lib/api";
import { useMe, useNotifications, usePortalAuth } from "@/lib/hooks/portal";
import { cx } from "@/lib/utils/cx";
import type { Profile } from "@/types/portal";
import { Mark, Wordmark } from "../ops/brand/Mark";
import { Button, ButtonLink } from "../ops/ui/Button";
import { Empty, Failed } from "../ops/ui/States";

const nav = [
  ["/portal/dashboard", "Home"],
  ["/portal/events", "Events"],
  ["/portal/my-events", "My events"],
  ["/portal/announcements", "Announcements"],
] as const;
const more = [["/portal/notifications", "Notifications"], ["/portal/profile", "Profile"]] as const;
const isAt = (path: string, href: string) => path === href || path.startsWith(`${href}/`) || (href === "/portal/my-events" && path.startsWith("/portal/schedule/")) || (href === "/portal/my-events" && path.startsWith("/portal/resources/"));

const MeContext = createContext<Profile | null>(null);
/** The participant signed in. Only for components inside the shell. */
export function useProfile(): Profile {
  const me = useContext(MeContext);
  if (!me) throw new Error("useProfile needs PortalShell above it");
  return me;
}

export function PortalLogo() {
  return (
    <span className="flex items-center gap-3">
      <Mark className="h-10 w-auto" />
      <span><Wordmark className="h-[0.95rem] w-auto" /><span className="mt-1.5 block text-sm leading-none text-silver">Events</span></span>
    </span>
  );
}

function Full({ children }: { children: ReactNode }) {
  return <main className="grid min-h-dvh place-items-center">{children}</main>;
}

/** Shown in place of the portal in demo mode, which has no participants, payments or progress to show truthfully. */
export function NeedsServer() {
  return <Full><Empty title="The participant portal needs the live server." action={<ButtonLink href="/ops/dashboard" variant="secondary" size="sm">Open the demo for organisers</ButtonLink>}>This site is running on demo data. Set NEXT_PUBLIC_API_MODE to live to use the portal.</Empty></Full>;
}

function MobileMenu({ path, signOut }: { path: string; signOut: () => void }) {
  const menu = useRef<HTMLDialogElement>(null);
  const close = () => menu.current?.close();
  return (
    <div className="lg:hidden">
      <button type="button" aria-label="Open menu" onClick={() => menu.current?.showModal()} className="grid size-11 place-items-center rounded-full bg-white text-obsidian"><Menu size={20} /></button>
      <dialog ref={menu} aria-label="Menu" className="ops-menu h-dvh max-h-none w-full max-w-none flex-col bg-obsidian px-5 py-4 text-white open:flex">
        <div className="flex items-center justify-between">
          <PortalLogo />
          <button type="button" aria-label="Close menu" onClick={close} className="grid size-11 place-items-center rounded-full bg-white text-obsidian"><X size={20} /></button>
        </div>
        <nav aria-label="Main" className="mt-auto pt-8">
          <ul>
            {[...nav, ...more].map(([href, label]) => (
              <li key={href} className="border-b border-white/20">
                <Link href={href} onClick={close} aria-current={isAt(path, href) ? "page" : undefined} className="display flex min-h-13 items-center justify-between py-2 text-[1.55rem] font-[420]! aria-[current=page]:font-[680]!">
                  {label}{isAt(path, href) && <span aria-hidden className="size-2.5 rounded-full bg-white" />}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <button type="button" onClick={() => { close(); signOut(); }} className="mt-4 flex min-h-11 items-center gap-2 self-start pb-4 font-medium"><LogOut size={18} aria-hidden />Log out</button>
      </dialog>
    </div>
  );
}

function Header() {
  const path = usePathname();
  const { signOut } = usePortalAuth();
  const unread = useNotifications().data?.unread ?? 0;
  const round = "relative grid size-11 place-items-center rounded-full transition-colors hover:bg-white/15 aria-[current=page]:bg-white aria-[current=page]:text-obsidian";
  return (
    <header className="sticky top-0 z-20 bg-obsidian text-white">
      <div className="mx-auto flex max-w-[1240px] items-center gap-2 px-4 py-2.5 sm:px-6 lg:px-8">
        <Link href="/portal/dashboard" aria-label="DSCS Events, home"><PortalLogo /></Link>
        <nav aria-label="Main" className="ml-8 hidden lg:block">
          <ul className="flex gap-1">
            {nav.map(([href, label]) => (
              <li key={href}>
                <Link href={href} aria-current={isAt(path, href) ? "page" : undefined} className="flex min-h-11 items-center rounded-full px-4 text-silver transition-colors hover:bg-white/10 hover:text-white aria-[current=page]:bg-white aria-[current=page]:font-medium aria-[current=page]:text-obsidian">{label}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <Link href="/portal/notifications" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"} aria-current={isAt(path, "/portal/notifications") ? "page" : undefined} className={round}>
            <Bell size={20} aria-hidden />
            {unread > 0 && <span aria-hidden className="absolute top-0.5 right-0 grid h-5 min-w-5 place-items-center rounded-full bg-white px-1 text-xs font-semibold text-obsidian shadow-[0_0_0_2px_var(--color-obsidian)]">{unread > 99 ? "99+" : unread}</span>}
          </Link>
          <Link href="/portal/profile" aria-label="Profile" aria-current={isAt(path, "/portal/profile") ? "page" : undefined} className={cx(round, "max-sm:hidden")}><UserRound size={20} aria-hidden /></Link>
          <button type="button" aria-label="Log out" title="Log out" onClick={() => void signOut()} className={cx(round, "max-lg:hidden")}><LogOut size={19} aria-hidden /></button>
          <MobileMenu path={path} signOut={() => void signOut()} />
        </div>
      </div>
    </header>
  );
}

export function PortalShell({ children }: { children: ReactNode }) {
  const me = useMe();
  const router = useRouter();
  const path = usePathname();
  const { signOut } = usePortalAuth();
  const code = me.error instanceof ApiError ? me.error.code : undefined;
  const signedOut = code === "UNAUTHENTICATED";
  useEffect(() => {
    if (signedOut) router.replace(`/portal/login?next=${encodeURIComponent(path)}`);
  }, [signedOut, router, path]);

  if (isMock) return <NeedsServer />;
  if (!me.data) {
    if (code === "FORBIDDEN") {
      return (
        <Full>
          <Empty title="This account is for organisers." action={<div className="flex flex-wrap gap-3"><ButtonLink href="/ops/dashboard" size="sm">Go to EventOps</ButtonLink><Button size="sm" variant="secondary" onClick={() => void signOut()}>Log out</Button></div>}>
            To take part in an event, sign up in the portal with another email address.
          </Empty>
        </Full>
      );
    }
    return <Full>{me.error && !signedOut ? <Failed error={me.error} retry={() => void me.refetch()} /> : <div role="status"><Mark className="h-20 w-auto animate-pulse" /><span className="sr-only">Loading</span></div>}</Full>;
  }
  return (
    <MeContext value={me.data}>
      <a href="#main" className="sr-only z-50 bg-white p-3 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <div className="flex min-h-dvh flex-col">
        <Header />
        <main id="main" className="mx-auto w-full max-w-[1240px] flex-1 px-4 py-8 sm:px-6 lg:px-8 lg:py-11">{children}</main>
        <footer className="mx-auto w-full max-w-[1240px] px-4 py-8 text-sm text-muted sm:px-6 lg:px-8">Department Society of Cyber Security, VIT Chennai. All times are Indian time.</footer>
      </div>
    </MeContext>
  );
}
