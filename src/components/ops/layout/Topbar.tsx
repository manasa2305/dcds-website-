"use client";

import { Bell, ChevronDown, LogOut, UserRound } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useAuth } from "@/lib/hooks/useAuth";
import { can } from "@/lib/permissions";
import type { SessionUser } from "@/types";
import { Assistant } from "../assistant/Assistant";
import { EventSelector } from "../events/EventSelector";
import { SearchInput } from "../ui/Input";
import { MobileNavigation } from "./MobileNavigation";

/** A button with a small panel under it. Closes when focus or a click goes elsewhere. */
function Popout({ label, button, children, className }: { label: string; button: ReactNode; children: ReactNode; className: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  return (
    <div
      ref={ref}
      className="relative"
      onBlur={(e) => !ref.current?.contains(e.relatedTarget) && setOpen(false)}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !open) return;
        setOpen(false);
        trigger.current?.focus();
      }}
    >
      <button ref={trigger} type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)} className={className}>{button}</button>
      {open && <div tabIndex={-1} className="absolute top-full right-0 z-30 mt-2 w-72 rounded-card border border-line bg-white p-4 outline-none">{children}</div>}
    </div>
  );
}

export function Topbar({ user }: { user: SessionUser }) {
  const router = useRouter();
  const { signOut } = useAuth();
  const search = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get("q") ?? "").trim();
    router.push(q ? `/ops/participants?q=${encodeURIComponent(q)}` : "/ops/participants");
  };
  return (
    <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-line bg-white px-4 py-2.5 sm:gap-3 lg:px-8">
      <MobileNavigation user={user} />
      <EventSelector />
      <form role="search" onSubmit={search} className="ml-auto hidden w-64 md:block xl:w-80">
        <SearchInput label="Find a participant" name="q" />
      </form>
      <Assistant user={user} />
      <Popout label="Notifications" button={<Bell size={20} />} className="grid size-11 place-items-center rounded-full transition-colors hover:bg-wash max-sm:hidden">
        <p className="font-medium">Notifications aren&apos;t available yet</p>
        <p className="mt-1 text-sm text-muted">Low stock is shown on the goodies inventory page meanwhile.</p>
      </Popout>
      <Popout
        label={`Account: ${user.name}`}
        button={<><UserRound size={20} aria-hidden /><span className="max-w-32 truncate max-xl:hidden">{user.name}</span><ChevronDown size={16} aria-hidden className="max-sm:hidden" /></>}
        className="flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full px-3 font-medium transition-colors hover:bg-wash"
      >
        <p className="truncate font-medium">{user.name}</p>
        <p className="truncate text-sm text-muted">{user.email}</p>
        <p className="mt-1 text-sm text-muted">{can(user, "events:manage") ? "Admin" : "Organiser"}</p>
        <button type="button" onClick={() => void signOut()} className="mt-3 flex min-h-11 w-full items-center gap-2 border-t border-line pt-3 font-medium hover:underline">
          <LogOut size={18} aria-hidden /> Log out
        </button>
      </Popout>
    </header>
  );
}
