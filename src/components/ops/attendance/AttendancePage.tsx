"use client";

import { Download, ScanLine } from "lucide-react";
import { exportAttendance } from "@/lib/csv/export";
import { useAttendance } from "@/lib/hooks/queries";
import { can } from "@/lib/permissions";
import { formatDateTime, formatNumber, percent } from "@/lib/utils/format";
import type { AttendanceRecord, OpsEvent } from "@/types";
import { useUser } from "../layout/OpsShell";
import { Button, ButtonLink } from "../ui/Button";
import { Card, PageHeader } from "../ui/Card";
import { Empty, Loaded } from "../ui/States";
import { Table, type Column } from "../ui/Table";
import { MethodBadge } from "./AttendanceStatus";
import { EventNotice } from "./EventNotice";
import { ManualCheckIn } from "./ManualCheckIn";

const columns: Column<AttendanceRecord>[] = [
  { title: "Name", lead: true, sort: (r) => r.participantName, cell: (r) => <span className="font-semibold">{r.participantName}</span> },
  { title: "Participant ID", sort: (r) => r.participantCode, cell: (r) => <span className="whitespace-nowrap">{r.participantCode}</span> },
  { title: "Method", sort: (r) => r.method, cell: (r) => <MethodBadge method={r.method} /> },
  { title: "Checked in", sort: (r) => r.checkedInAt, cell: (r) => formatDateTime(r.checkedInAt) },
  { title: "Organiser", spare: true, sort: (r) => r.checkedInBy, cell: (r) => r.checkedInBy },
];

export function AttendancePage({ event }: { event: OpsEvent }) {
  const records = useAttendance(event.id);
  const exporter = can(useUser(), "reports:view");
  return (
    <>
      <PageHeader title="Attendance" lead={`${formatNumber(event.presentCount)} of ${formatNumber(event.registeredCount)} checked in to ${event.name} (${percent(event.presentCount, event.registeredCount)}%).`}>
        <ButtonLink href="/ops/attendance/scanner"><ScanLine size={18} aria-hidden />Scan QR passes</ButtonLink>
      </PageHeader>
      <EventNotice event={event} />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <ManualCheckIn eventId={event.id} />
        <Card
          title="Checked in" note="Latest first" flush
          action={exporter && <Button variant="secondary" size="sm" disabled={!records.data?.length} onClick={() => exportAttendance(event.name, records.data ?? [])}><Download size={16} aria-hidden />Export</Button>}
        >
          <Loaded query={records}>
            {(rows) => <Table caption="Check-ins" columns={columns} rows={rows} rowKey={(r) => r.id} pageSize={10} empty={<Empty title="Nobody has checked in yet." />} />}
          </Loaded>
        </Card>
      </div>
    </>
  );
}
