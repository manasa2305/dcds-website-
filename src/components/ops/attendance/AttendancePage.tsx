"use client";

import { Download, ScanLine } from "lucide-react";
import { useState } from "react";
import { exportAttendance } from "@/lib/csv/export";
import { useAttendance } from "@/lib/hooks/queries";
import { can } from "@/lib/permissions";
import { formatDateTime, formatNumber, percent } from "@/lib/utils/format";
import { isSame, isSeveral, sessionKey, sessionName, sessionsOf } from "@/lib/utils/sessions";
import type { AttendanceRecord, OpsEvent, Session } from "@/types";
import { StatStrip } from "../dashboard/StatCard";
import { useUser } from "../layout/OpsShell";
import { Button, ButtonLink } from "../ui/Button";
import { Card, PageHeader } from "../ui/Card";
import { Select } from "../ui/Select";
import { Empty, Loaded } from "../ui/States";
import { Table, type Column } from "../ui/Table";
import { MethodBadge } from "./AttendanceStatus";
import { EventNotice } from "./EventNotice";
import { ManualCheckIn } from "./ManualCheckIn";
import { SessionPicker } from "./SessionPicker";

const columns: Column<AttendanceRecord>[] = [
  { title: "Name", lead: true, sort: (r) => r.participantName, cell: (r) => <span className="font-semibold">{r.participantName}</span> },
  { title: "Participant ID", sort: (r) => r.participantCode, cell: (r) => <span className="whitespace-nowrap">{r.participantCode}</span> },
  { title: "Method", sort: (r) => r.method, cell: (r) => <MethodBadge method={r.method} /> },
  { title: "Checked in", sort: (r) => r.checkedInAt, cell: (r) => formatDateTime(r.checkedInAt) },
  { title: "Organiser", spare: true, sort: (r) => r.checkedInBy, cell: (r) => r.checkedInBy },
];
const withSession: typeof columns = [...columns.slice(0, 2), { title: "Session", sort: sessionKey, cell: sessionName }, ...columns.slice(2)];

export function AttendancePage({ event }: { event: OpsEvent }) {
  const records = useAttendance(event.id);
  const [session, setSession] = useState<Session>();
  const [shown, setShown] = useState("");
  const several = isSeveral(event);
  const sessions = sessionsOf(event);
  const exporter = can(useUser(), "reports:view");
  return (
    <>
      <PageHeader title="Attendance" lead={`${formatNumber(event.presentCount)} of ${formatNumber(event.registeredCount)} ${several ? "came at least once" : "checked in"} to ${event.name} (${percent(event.presentCount, event.registeredCount)}%).`}>
        <ButtonLink href="/ops/attendance/scanner"><ScanLine size={18} aria-hidden />Scan QR passes</ButtonLink>
      </PageHeader>
      <EventNotice event={event} />
      {several && <div className="mb-4"><StatStrip stats={sessions.map((s) => ({ label: sessionName(s), value: records.data?.filter((r) => isSame(r, s)).length ?? "" }))} /></div>}
      <SessionPicker event={event} value={session} onChange={setSession} />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <ManualCheckIn event={event} session={session} />
        <Card
          title="Checked in" note="Latest first" flush
          action={exporter && <Button variant="secondary" size="sm" disabled={!records.data?.length} onClick={() => exportAttendance(event, records.data ?? [])}><Download size={16} aria-hidden />Export</Button>}
        >
          <Loaded query={records}>
            {(rows) => (
              <>
                {several && <div className="px-6 pb-4"><Select label="Show" value={shown} onChange={(e) => setShown(e.target.value)} className="max-w-56" options={[["", "Every session"], ...sessions.map((s) => [sessionKey(s), sessionName(s)] as const)]} /></div>}
                <Table caption="Check-ins" columns={several ? withSession : columns} rows={shown ? rows.filter((r) => sessionKey(r) === shown) : rows} rowKey={(r) => r.id} pageSize={10} empty={<Empty title="Nobody has checked in yet." />} />
              </>
            )}
          </Loaded>
        </Card>
      </div>
    </>
  );
}
