"use client";

import { ScanLine } from "lucide-react";
import type { OpsEvent } from "@/types";
import { EventNotice } from "../attendance/EventNotice";
import { ButtonLink } from "../ui/Button";
import { PageHeader } from "../ui/Card";
import { DistributionForm } from "./DistributionForm";
import { DistributionHistory } from "./DistributionHistory";

export function DistributionPage({ event }: { event: OpsEvent }) {
  return (
    <>
      <PageHeader title="Distribution" lead={`Hand out goodies at ${event.name} and see who received what.`}>
        <ButtonLink href="/ops/distribution/scanner"><ScanLine size={18} aria-hidden />Scan QR passes</ButtonLink>
      </PageHeader>
      <EventNotice event={event} />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <DistributionForm eventId={event.id} />
        <DistributionHistory event={event} />
      </div>
    </>
  );
}
