"use client";

import { ChevronsUpDown } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { selectEvent, useCurrentEvent } from "@/lib/hooks/useCurrentEvent";
import { statusLabel } from "./EventStatusBadge";

/** Chooses the event that every page is about. */
export function EventSelector() {
  const { events, event } = useCurrentEvent();
  const path = usePathname();
  const router = useRouter();
  if (!event) return null;
  return (
    <div className="relative min-w-0 flex-1 md:max-w-xs">
      <select
        aria-label="Current event"
        value={event.id}
        onChange={(e) => {
          selectEvent(e.target.value);
          // On one event's own page, the address has to follow.
          if (path.startsWith("/ops/events/")) router.push(`/ops/events/${encodeURIComponent(e.target.value)}`);
        }}
        className="min-h-11 w-full appearance-none truncate rounded-full bg-studio pr-10 pl-5 font-semibold transition-colors hover:bg-wash"
      >
        {events.map(({ id, name, status }) => <option key={id} value={id}>{name} ({statusLabel(status).toLowerCase()})</option>)}
      </select>
      <ChevronsUpDown size={16} aria-hidden className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2" />
    </div>
  );
}
