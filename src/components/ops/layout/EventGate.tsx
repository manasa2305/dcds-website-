"use client";

import { Fragment, type ReactNode } from "react";
import { useCurrentEvent } from "@/lib/hooks/useCurrentEvent";
import { can } from "@/lib/permissions";
import type { OpsEvent } from "@/types";
import { ButtonLink } from "../ui/Button";
import { Card } from "../ui/Card";
import { Empty, Failed, Loading } from "../ui/States";
import { useUser } from "./OpsShell";

/**
 * Gives a page the current event. The key starts the page afresh when the event
 * changes, so a search or a chosen participant can't carry over from the last one.
 */
export function EventGate({ children }: { children: (event: OpsEvent) => ReactNode }) {
  const { event, error, isPending, refetch } = useCurrentEvent();
  const user = useUser();
  if (event) return <Fragment key={event.id}>{children(event)}</Fragment>;
  if (isPending) return <Card><Loading /></Card>;
  if (error) return <Card><Failed error={error} retry={() => void refetch()} /></Card>;
  return (
    <Card>
      {can(user, "events:manage") ? (
        <Empty title="There are no events yet." action={<ButtonLink href="/ops/events">Go to events</ButtonLink>}>Create one to start registering participants.</Empty>
      ) : (
        <Empty title="You aren't assigned to an event yet.">Ask an admin to add you to one.</Empty>
      )}
    </Card>
  );
}
