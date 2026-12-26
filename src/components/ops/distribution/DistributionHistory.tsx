"use client";

import { Download } from "lucide-react";
import { useDeferredValue, useMemo, useState } from "react";
import { exportDistributions } from "@/lib/csv/export";
import { useDistributions } from "@/lib/hooks/queries";
import { can } from "@/lib/permissions";
import { formatDateTime } from "@/lib/utils/format";
import type { Distribution, OpsEvent } from "@/types";
import { useUser } from "../layout/OpsShell";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { SearchInput } from "../ui/Input";
import { Empty, Loaded } from "../ui/States";
import { Table, type Column } from "../ui/Table";

const columns: Column<Distribution>[] = [
  { title: "Name", lead: true, sort: (d) => d.participantName, cell: (d) => <span className="font-semibold">{d.participantName}</span> },
  { title: "Participant ID", sort: (d) => d.participantCode, cell: (d) => <span className="whitespace-nowrap">{d.participantCode}</span> },
  { title: "Goodie", sort: (d) => d.goodieName, cell: (d) => d.goodieName },
  { title: "Quantity", numeric: true, sort: (d) => d.quantity, cell: (d) => d.quantity },
  { title: "Organiser", spare: true, sort: (d) => d.issuedBy, cell: (d) => d.issuedBy },
  { title: "Issued", sort: (d) => d.issuedAt, cell: (d) => formatDateTime(d.issuedAt) },
];

export function DistributionHistory({ event }: { event: OpsEvent }) {
  const distributions = useDistributions(event.id);
  const exporter = can(useUser(), "reports:view");
  const [text, setText] = useState("");
  const query = useDeferredValue(text.trim().toLowerCase());
  const shown = useMemo(
    () => (distributions.data ?? []).filter((d) => `${d.participantName} ${d.participantCode} ${d.goodieName} ${d.issuedBy}`.toLowerCase().includes(query)),
    [distributions.data, query],
  );
  return (
    <Card
      title="Distribution history" note="Latest first" flush
      action={exporter && <Button variant="secondary" size="sm" disabled={!shown.length} onClick={() => exportDistributions(event.name, shown)}><Download size={16} aria-hidden />Export</Button>}
    >
      <Loaded query={distributions}>
        {(all) => (
          <>
            {all.length > 0 && <SearchInput label="Search by name, ID, goodie or organiser" value={text} onChange={(e) => setText(e.target.value)} className="mx-6 mb-3" />}
            <Table caption="Distributions" columns={columns} rows={shown} rowKey={(d) => d.id} pageSize={12} empty={<Empty title={all.length ? "Nothing matches that search." : "Nothing has been handed out yet."} />} />
          </>
        )}
      </Loaded>
    </Card>
  );
}
