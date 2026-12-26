"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { useEvents } from "@/lib/hooks/queries";
import { can } from "@/lib/permissions";
import type { OpsEvent } from "@/types";
import { useUser } from "../layout/OpsShell";
import { Button } from "../ui/Button";
import { Card, PageHeader } from "../ui/Card";
import { Empty, Loaded } from "../ui/States";
import { EventCard } from "./EventCard";
import { EventForm } from "./EventForm";

/** In progress first, then what is coming up, soonest first, then the past, latest first. */
function inOrder(events: OpsEvent[]) {
  const group = { LIVE: 0, UPCOMING: 1, DRAFT: 1, COMPLETED: 2, CANCELLED: 3 };
  return [...events].sort((a, b) => group[a.status] - group[b.status] || (group[a.status] >= 2 ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)));
}

export function EventsPage() {
  const events = useEvents();
  const manager = can(useUser(), "events:manage");
  const [creating, setCreating] = useState(false);
  const create = <Button onClick={() => setCreating(true)}><Plus size={18} aria-hidden />Create event</Button>;
  return (
    <>
      <PageHeader title="Events" lead={manager ? undefined : "The events you're assigned to."}>{manager && create}</PageHeader>
      {events.data?.length ? (
        <ul className="grid gap-4 md:grid-cols-2 2xl:grid-cols-3">{inOrder(events.data).map((event) => <EventCard key={event.id} event={event} />)}</ul>
      ) : (
        <Card>
          <Loaded query={events}>
            {() => manager ? <Empty title="There are no events yet.">Create one to start registering participants.</Empty> : <Empty title="You aren't assigned to an event yet.">Ask an admin to add you to one.</Empty>}
          </Loaded>
        </Card>
      )}
      {creating && <EventForm onClose={() => setCreating(false)} />}
    </>
  );
}
