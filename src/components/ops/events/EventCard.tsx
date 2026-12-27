import Link from "next/link";
import { formatClock, formatDays, formatNumber, percent } from "@/lib/utils/format";
import type { OpsEvent } from "@/types";
import { EventStatusBadge } from "./EventStatusBadge";

export function EventCard({ event }: { event: OpsEvent }) {
  const full = percent(event.registeredCount, event.capacity);
  return (
    <li className="relative flex flex-col rounded-card bg-white p-6 shadow-[inset_0_0_0_1.5px_transparent] transition-shadow hover:shadow-[inset_0_0_0_1.5px_var(--color-obsidian)]">
      <div className="flex items-start justify-between gap-4">
        <h2 className="text-xl leading-snug font-semibold">
          <Link href={`/ops/events/${encodeURIComponent(event.id)}`} className="after:absolute after:inset-0 after:rounded-card">{event.name}</Link>
        </h2>
        <EventStatusBadge status={event.status} />
      </div>
      <p className="mt-3">{formatDays(event.date, event.endDate)}, {formatClock(event.startTime)} to {formatClock(event.endTime)}</p>
      <p className="text-muted">{event.venue}</p>
      <div className="mt-auto pt-7">
        <div className="h-1.5 overflow-hidden rounded-full bg-wash" aria-hidden><div className="h-full bg-obsidian" style={{ width: `${full}%` }} /></div>
        <p className="mt-2.5 flex flex-wrap justify-between gap-x-4 text-sm">
          <span>{formatNumber(event.registeredCount)} of {formatNumber(event.capacity)} places taken</span>
          <span className="text-muted">{percent(event.presentCount, event.registeredCount)}% attendance</span>
        </p>
      </div>
    </li>
  );
}
