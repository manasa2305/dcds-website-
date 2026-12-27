"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { exportReport } from "@/lib/csv/export";
import { useGoodies, useReport } from "@/lib/hooks/queries";
import type { OpsEvent, ReportFilter } from "@/types";
import { Button } from "../ui/Button";
import { Card, PageHeader } from "../ui/Card";
import { Loaded } from "../ui/States";
import { ReportFilters } from "./ReportFilters";
import { ReportSummary } from "./ReportSummary";

export function ReportsPage({ event }: { event: OpsEvent }) {
  const [filter, setFilter] = useState<ReportFilter>({});
  const report = useReport(event.id, filter);
  const goodies = useGoodies(event.id);
  return (
    <>
      <PageHeader title="Reports" lead="Attendance figures follow the event and date. Goodies issued and the list follow every filter.">
        <Button disabled={!report.data?.rows.length} onClick={() => report.data && exportReport(event, report.data)}><Download size={18} aria-hidden />Export CSV</Button>
      </PageHeader>
      <div className="space-y-4">
        <ReportFilters event={event} goodies={goodies.data ?? []} filter={filter} onChange={setFilter} />
        {report.data ? <ReportSummary event={event} report={report.data} /> : <Card><Loaded query={report}>{() => null}</Loaded></Card>}
      </div>
    </>
  );
}
