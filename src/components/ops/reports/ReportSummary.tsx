import { formatDateTime, percent } from "@/lib/utils/format";
import { isSeveral, sessionsOf } from "@/lib/utils/sessions";
import type { OpsEvent, Report } from "@/types";
import { AttendanceStatus } from "../attendance/AttendanceStatus";
import { StatStrip } from "../dashboard/StatCard";
import { Card } from "../ui/Card";
import { Empty } from "../ui/States";
import { Table, type Column } from "../ui/Table";

type Row = Report["rows"][number];
const columns: Column<Row>[] = [
  { title: "Name", lead: true, sort: (r) => r.participantName, cell: (r) => <span className="font-semibold">{r.participantName}</span> },
  { title: "Participant ID", sort: (r) => r.participantCode, cell: (r) => <span className="whitespace-nowrap">{r.participantCode}</span> },
  { title: "College", spare: true, sort: (r) => r.college, cell: (r) => r.college },
  { title: "Attendance", sort: (r) => (r.present ? 0 : 1), cell: (r) => <AttendanceStatus present={r.present} /> },
  { title: "Checked in", spare: true, sort: (r) => r.checkedInAt ?? "", cell: (r) => (r.checkedInAt ? formatDateTime(r.checkedInAt) : "Not yet") },
  { title: "Goodies received", cell: (r) => r.goodies.map((g) => `${g.quantity} × ${g.name}`).join(", ") || <span className="text-muted">None</span> },
  { title: "Items", numeric: true, sort: (r) => r.totalQuantity, cell: (r) => r.totalQuantity },
];

export function ReportSummary({ event, report: { totals, rows } }: { event: OpsEvent; report: Report }) {
  const all = sessionsOf(event).length;
  const shown = isSeveral(event) ? [...columns.slice(0, 5), { title: "Sessions", sort: (r: Row) => r.checkIns.length, cell: (r: Row) => `${r.checkIns.length} of ${all}` }, ...columns.slice(5)] : columns;
  return (
    <div className="space-y-4">
      <StatStrip
        stats={[
          { label: "Total participants", value: totals.totalParticipants },
          { label: "Present", value: totals.present },
          { label: "Absent", value: totals.absent },
          { label: "Attendance", value: `${percent(totals.present, totals.totalParticipants)}%` },
          { label: "Goodies issued", value: totals.goodiesIssued },
          { label: "Remaining inventory", value: totals.remainingInventory, note: "As of now" },
        ]}
      />
      <Card title="By participant" note="Attendance and the goodies each person received" flush>
        <Table caption="Report by participant" columns={shown} rows={rows} rowKey={(r) => r.participantId} empty={<Empty title="Nobody matches these filters." />} />
      </Card>
    </div>
  );
}
