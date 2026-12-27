"use client";

import { ScanLine } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import type { ComponentProps } from "react";
import { useDashboardStats } from "@/lib/hooks/queries";
import { can } from "@/lib/permissions";
import { formatDays } from "@/lib/utils/format";
import { isSeveral, sessionName } from "@/lib/utils/sessions";
import type { OpsEvent } from "@/types";
import { EventStatusBadge } from "../events/EventStatusBadge";
import { useUser } from "../layout/OpsShell";
import { ButtonLink } from "../ui/Button";
import { Card, PageHeader } from "../ui/Card";
import { Empty, Loaded, Loading } from "../ui/States";
import type { AttendanceChart as Attendance } from "./AttendanceChart";
import { AttendanceProgress } from "./AttendanceProgress";
import type { DistributionChart as Distribution } from "./DistributionChart";
import { RecentActivity } from "./RecentActivity";
import { StatStrip } from "./StatCard";

// The figures and names are what people come for, so they don't wait for the drawing library, or fail with it.
const Drawing = () => <Card className="h-full"><Loading rows={6} /></Card>;
const Missing = () => <Card className="h-full"><Empty title="This chart couldn't be loaded.">Reload the page to try again.</Empty></Card>;
const AttendanceChart = dynamic<ComponentProps<typeof Attendance>>(() => import("./AttendanceChart").then((m) => m.AttendanceChart, () => Missing), { ssr: false, loading: Drawing });
const DistributionChart = dynamic<ComponentProps<typeof Distribution>>(() => import("./DistributionChart").then((m) => m.DistributionChart, () => Missing), { ssr: false, loading: Drawing });

const methods = { QR: "QR code", MANUAL: "Manual" };

export function Overview({ event }: { event: OpsEvent }) {
  const stats = useDashboardStats(event.id);
  // Organisers who aren't admins see attendance and what is being handed out, not the stock figures.
  const full = can(useUser(), "inventory:view");
  const more = (href: string) => <Link href={href} className="link text-sm">See all</Link>;
  return (
    <>
      <PageHeader
        title={event.name}
        lead={<span className="flex flex-wrap items-center gap-x-4 gap-y-2"><EventStatusBadge status={event.status} />{formatDays(event.date, event.endDate)}, {event.venue}</span>}
      >
        <ButtonLink href="/ops/attendance/scanner"><ScanLine size={18} aria-hidden />Scan passes</ButtonLink>
      </PageHeader>
      {stats.data === undefined ? <Card><Loaded query={stats} rows={8}>{() => null}</Loaded></Card> : (
        <div className="grid gap-4 xl:grid-cols-12">
          <div className="xl:col-span-5"><AttendanceProgress present={stats.data.present} total={stats.data.totalParticipants} several={isSeveral(event)} /></div>
          <div className="min-w-0 xl:col-span-7"><AttendanceChart points={stats.data.checkInsOverTime} /></div>
          <div className="xl:col-span-12">
            <StatStrip
              stats={[
                { label: "Total participants", value: stats.data.totalParticipants },
                { label: "Goodies distributed", value: stats.data.distributed },
                ...(full ? [{ label: "Total goodies stock", value: stats.data.totalStock }, { label: "Remaining stock", value: stats.data.remaining }] : []),
              ]}
            />
          </div>
          {full && <div className="min-w-0 xl:col-span-6"><DistributionChart goodies={stats.data.goodies} /></div>}
          <div className="min-w-0 xl:col-span-6">
            <RecentActivity
              title="Recent check-ins" empty="Nobody has checked in yet." action={more("/ops/attendance")}
              items={stats.data.recentCheckIns.map((r) => ({ id: r.id, title: r.participantName, detail: `${r.participantCode}, ${isSeveral(event) ? `${sessionName(r).toLowerCase()}, ` : ""}${methods[r.method]}`, at: r.checkedInAt }))}
            />
          </div>
          <div className="min-w-0 xl:col-span-6">
            <RecentActivity
              title="Recent distributions" empty="Nothing has been handed out yet." action={more("/ops/distribution")}
              items={stats.data.recentDistributions.map((d) => ({ id: d.id, title: d.participantName, detail: `${d.quantity} × ${d.goodieName}, by ${d.issuedBy}`, at: d.issuedAt }))}
            />
          </div>
          {full && (
            <div className="min-w-0 xl:col-span-6">
              <RecentActivity title="Event activity" empty="No changes recorded yet." items={stats.data.activity.map((a) => ({ id: a.id, title: a.text, detail: a.by, at: a.at }))} />
            </div>
          )}
        </div>
      )}
    </>
  );
}
