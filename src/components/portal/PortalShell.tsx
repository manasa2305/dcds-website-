"use client";

import { Bell, LogOut, Menu, UserRound, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { ApiError, isMock } from "@/lib/api";
import { useMe, useNotifications, usePortalAuth, useSignedIn } from "@/lib/hooks/portal";
import { cx } from "@/lib/utils/cx";
import type { Profile } from "@/types/portal";
import { Mark, Wordmark } from "../ops/brand/Mark";
import { Button, ButtonLink } from "../ops/ui/Button";
import { Empty, Failed } from "../ops/ui/States";
import { FirstPasswordScreen } from "./Auth";
import { Full, NeedsServer, PortalLogo } from "./Frame";
import { Rings } from "./Rings";
import { Signature } from "./Signature";
import "./portal.css";

const nav = [
  ["/portal/dashboard", "Home"],
  ["/portal/my-events", "My events"],
  ["/", "All events"],
  ["/portal/announcements", "Announcements"],
  ["/portal/support", "Support"],
] as const;
const more = [["/portal/notifications", "Notifications"], ["/portal/profile", "Profile"]] as const;
const parts = [["/portal/schedule/", "/portal/my-events"], ["/portal/resources/", "/portal/my-events"]] as const;
const isAt = (path: string, href: string) => {
  // The payment page belongs to an event of theirs. The rest of /portal/events is the public list.
  const at = parts.find(([start]) => path.startsWith(start))?.[1] ?? (path.endsWith("/payment") ? "/portal/my-events" : path.startsWith("/portal/events/") ? "/" : path);
  return at === href || (href !== "/" && at.startsWith(`${href}/`));
};

const MeContext = createContext<Profile | null>(null);
/** The participant signed in. Only for components inside the shell. */
export function useProfile(): Profile {
  const me = useContext(MeContext);
  if (!me) throw new Error("useProfile needs PortalShell above it");
  return me;
}
/** The same for pages that are open to everyone: null when nobody is signed in, or it isn't a participant. */
export const useViewer = () => useContext(MeContext);

function MobileMenu({ path, signOut }: { path: string; signOut: () => void }) {
  const menu = useRef<HTMLDialogElement>(null);
  const close = () => menu.current?.close();
  return (
    <div className="lg:hidden">
      <button type="button" aria-label="Open menu" onClick={() => menu.current?.showModal()} className="grid size-11 place-items-center rounded-full bg-white text-obsidian"><Menu size={20} /></button>
      <dialog ref={menu} aria-label="Menu" className="ops-menu h-dvh max-h-none w-full max-w-none flex-col overflow-x-hidden bg-obsidian px-6 py-5 text-white open:flex">
        <Rings className="-top-40 -right-44 w-[34rem] opacity-60" />
        <div className="relative flex items-center justify-between">
          <PortalLogo />
          <button type="button" aria-label="Close menu" onClick={close} className="grid size-11 place-items-center rounded-full bg-white text-obsidian"><X size={20} /></button>
        </div>
        <nav aria-label="Main" className="relative mt-auto pt-8">
          <ul>
            {[...nav, ...more].map(([href, label], i) => (
              <li key={href} className="menu-row border-b border-white/20" style={{ "--i": i } as CSSProperties}>
                <Link href={href} onClick={close} aria-current={isAt(path, href) ? "page" : undefined} className="display flex min-h-13 items-center justify-between py-2 text-[1.55rem] font-[420]! aria-[current=page]:font-[680]!">
                  {label}{isAt(path, href) && <span aria-hidden className="size-2.5 rounded-full bg-white" />}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <button type="button" onClick={() => { close(); signOut(); }} className="relative mt-4 flex min-h-11 items-center gap-2 self-start pb-4 font-medium"><LogOut size={18} aria-hidden />Log out</button>
      </dialog>
    </div>
  );
}

/** The menu bar, floating over the page. */
function Bar({ children }: { children: ReactNode }) {
  return (
    <header className="portal-bar sticky top-0 z-20 px-2 pt-2 sm:px-4 sm:pt-3 lg:px-6">
      <div className="slab mx-auto flex max-w-[1208px] items-center gap-2 rounded-full! py-2 pr-2.5 pl-5 lg:pl-6">{children}</div>
    </header>
  );
}

function Header() {
  const path = usePathname();
  const { signOut } = usePortalAuth();
  const unread = useNotifications().data?.unread ?? 0;
  const round = "relative grid size-11 place-items-center rounded-full transition-colors hover:bg-white/15 aria-[current=page]:bg-white aria-[current=page]:text-obsidian";
  return (
    <Bar>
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
    </Bar>
  );
}

/** For people who aren't signed in as a participant. */
function VisitorHeader({ signedIn }: { signedIn: boolean | undefined }) {
  // From the page of an event, logging in goes on to their own page about it.
  const event = /^\/portal\/events\/([\w-]+)$/.exec(usePathname())?.[1];
  return (
    <Bar>
        <Link href="/" aria-label="DSCS Events, all events"><PortalLogo /></Link>
        {signedIn ? <ButtonLink href="/portal/dashboard" variant="inverse" className="ml-auto">My account</ButtonLink> : <ButtonLink href={event ? `/portal/login?next=/portal/my-events/${event}` : "/portal/login"} variant="inverse" className="ml-auto">Log in</ButtonLink>}
    </Bar>
  );
}

function Page({ me, header, children }: { me: Profile | null; header: ReactNode; children: ReactNode }) {
  return (
    <MeContext value={me}>
      <a href="#main" className="sr-only z-50 bg-white p-3 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">Skip to content</a>
      <div className="portal flex min-h-dvh flex-col">
        {header}
        <main id="main" className="mx-auto w-full max-w-[1240px] flex-1 px-4 py-8 sm:px-6 lg:px-8 lg:py-12">{children}</main>
        <footer className="relative z-[2] mt-10 overflow-hidden bg-obsidian text-white">
          <div className="relative mx-auto flex w-full max-w-[1240px] flex-wrap items-end gap-x-12 gap-y-8 px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
            <Signature className="h-40 w-auto shrink-0 lg:h-52" />
            <div className="min-w-0 flex-1 basis-60">
              <Wordmark className="h-8 w-auto lg:h-10" />
              <p className="mt-5 text-sm text-silver">Department Society of Cyber Security, VIT Chennai. All times are Indian time.</p>
            </div>
            {!me && <Link href="/ops/login" className="link text-sm">Organiser sign-in</Link>}
          </div>
        </footer>
      </div>
    </MeContext>
  );
}

/** Around the pages that anyone can open. They never wait for a session, and never send anyone away. */
function OpenShell({ children }: { children: ReactNode }) {
  const signedIn = useSignedIn();
  const me = useMe(signedIn === true).data;
  if (isMock) return <NeedsServer />;
  const viewer = signedIn && me ? me : null;
  return <Page me={viewer} header={viewer ? <Header /> : <VisitorHeader signedIn={signedIn} />}>{children}</Page>;
}

function OwnShell({ children }: { children: ReactNode }) {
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
    if (code === "PASSWORD_CHANGE_REQUIRED") return <FirstPasswordScreen signOut={() => void signOut()} />;
    if (code === "FORBIDDEN") {
      return (
        <Full>
          <Empty title="This page is for participants." action={<div className="flex flex-wrap gap-3"><ButtonLink href="/ops/dashboard" size="sm">Go to EventOps</ButtonLink><Button size="sm" variant="secondary" onClick={() => void signOut()}>Log out</Button></div>}>
            {me.error?.message}
          </Empty>
        </Full>
      );
    }
    return <Full>{me.error && !signedOut ? <Failed error={me.error} retry={() => void me.refetch()} /> : <div role="status"><Mark className="h-20 w-auto animate-pulse" /><span className="sr-only">Loading</span></div>}</Full>;
  }
  return <Page me={me.data} header={<Header />}>{children}</Page>;
}

export const PortalShell = ({ open, children }: { /** For pages that need no account. */ open?: boolean; children: ReactNode }) => (open ? <OpenShell>{children}</OpenShell> : <OwnShell>{children}</OwnShell>);
