"use client";

import { Boxes, ChevronRight, Gift, Globe, Pencil, ScanLine, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useEvent } from "@/lib/hooks/queries";
import { selectEvent } from "@/lib/hooks/useCurrentEvent";
import { can } from "@/lib/permissions";
import { isSeveral } from "@/lib/utils/sessions";
import { formatClock, formatDays, percent } from "@/lib/utils/format";
import { StatStrip } from "../dashboard/StatCard";
import { useUser } from "../layout/OpsShell";
import { Button } from "../ui/Button";
import { Card, PageHeader } from "../ui/Card";
import { Loaded } from "../ui/States";
import { EventForm } from "./EventForm";
import { EventStatusBadge } from "./EventStatusBadge";

export function EventDetails({ eventId }: { eventId: string }) {
  const query = useEvent(eventId);
  const manager = can(useUser(), "events:manage");
  const [editing, setEditing] = useState(false);
  const event = query.data;

  // Opening an event makes it the current one, so the selector and the links below agree with this page.
  const found = event?.id;
  useEffect(() => {
    if (found) selectEvent(found);
  }, [found]);

  if (!event) return <Card><Loaded query={query}>{() => null}</Loaded></Card>;

  const places = [
    { href: "/ops/participants", label: "Participants", note: "See who is registered", icon: Users },
    { href: "/ops/attendance", label: "Attendance", note: "Check people in", icon: ScanLine },
    ...(manager ? [{ href: "/ops/goodies", label: "Goodies inventory", note: "Stock for this event", icon: Boxes }] : []),
    { href: "/ops/distribution", label: "Distribution", note: "Hand out goodies", icon: Gift },
    ...(manager ? [{ href: `/ops/events/${encodeURIComponent(event.id)}/portal`, label: "Participant portal", note: "Registration, payment, timeline, schedule and rules", icon: Globe }] : []),
  ];
  return (
    <>
      <PageHeader title={event.name} lead={<EventStatusBadge status={event.status} />}>
        {manager && <Button variant="secondary" onClick={() => setEditing(true)}><Pencil size={17} aria-hidden />Edit event</Button>}
      </PageHeader>
      <div className="space-y-4">
        <StatStrip
          stats={[
            { label: "Registered", value: event.registeredCount, note: `${percent(event.registeredCount, event.capacity)}% of capacity` },
            { label: "Present", value: event.presentCount },
            { label: "Absent", value: event.registeredCount - event.presentCount },
            { label: "Attendance", value: `${percent(event.presentCount, event.registeredCount)}%` },
          ]}
        />
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="Details">
            {event.description && <p className="mb-5 max-w-[60ch]">{event.description}</p>}
            <dl className="grid grid-cols-[auto_1fr] gap-x-8 gap-y-2.5">
              {[
                ["Date", formatDays(event.date, event.endDate)],
                ["Time", `${formatClock(event.startTime)} to ${formatClock(event.endTime)}${isSeveral(event) ? " each day" : ""}`],
                ...(isSeveral(event) ? [["Attendance", `Every morning, and every evening from ${formatClock(event.eveningFrom)}`]] : []),
                ["Venue", event.venue],
                ["Capacity", String(event.capacity)],
              ].map(([term, value]) => <div key={term} className="contents"><dt className="text-muted">{term}</dt><dd>{value}</dd></div>)}
            </dl>
          </Card>
          <Card title="Work on this event" flush>
            <ul className="pb-2">
              {places.map(({ href, label, note, icon: Icon }) => (
                <li key={href} className="border-b border-line last:border-0">
                  <Link href={href} className="flex items-center gap-4 px-6 py-3.5 transition-[padding] duration-300 ease-dscs hover:pl-8">
                    <Icon size={20} aria-hidden />
                    <span className="flex-1"><span className="block font-medium">{label}</span><span className="block text-sm text-muted">{note}</span></span>
                    <ChevronRight size={18} aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
      {editing && <EventForm event={event} onClose={() => setEditing(false)} />}
    </>
  );
}
