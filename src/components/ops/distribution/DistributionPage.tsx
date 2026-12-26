"use client";

import type { OpsEvent } from "@/types";
import { EventNotice } from "../attendance/EventNotice";
import { PageHeader } from "../ui/Card";
import { DistributionForm } from "./DistributionForm";
import { DistributionHistory } from "./DistributionHistory";

export function DistributionPage({ event }: { event: OpsEvent }) {
  return (
    <>
      <PageHeader title="Distribution" lead={`Hand out goodies at ${event.name} and see who received what.`} />
      <EventNotice event={event} />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <DistributionForm eventId={event.id} />
        <DistributionHistory event={event} />
      </div>
    </>
  );
}
