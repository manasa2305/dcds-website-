"use client";

import { selectEvent, useCurrentEvent } from "@/lib/hooks/useCurrentEvent";
import type { Goodie, OpsEvent, ReportFilter } from "@/types";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Select } from "../ui/Select";

export function ReportFilters({ event, goodies, filter, onChange }: { event: OpsEvent; goodies: Goodie[]; filter: ReportFilter; onChange: (filter: ReportFilter) => void }) {
  const { events } = useCurrentEvent();
  const set = (part: ReportFilter) => onChange({ ...filter, ...part });
  return (
    <div className="grid items-end gap-4 rounded-card bg-white p-6 sm:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr_1fr_auto]">
      <Select label="Event" value={event.id} onChange={(e) => selectEvent(e.target.value)} options={events.map((e) => [e.id, e.name])} />
      <Input label="Date" type="date" value={filter.date ?? ""} onChange={(e) => set({ date: e.target.value || undefined })} />
      <Select label="Goodie" value={filter.goodieId ?? ""} onChange={(e) => set({ goodieId: e.target.value || undefined })} options={[["", "All goodies"], ...goodies.map((g) => [g.id, g.name] as const)]} />
      <Select label="Attendance" value={filter.attendance ?? ""} onChange={(e) => set({ attendance: (e.target.value || undefined) as ReportFilter["attendance"] })} options={[["", "Present and absent"], ["PRESENT", "Present"], ["ABSENT", "Absent"]]} />
      <Button variant="secondary" disabled={!Object.values(filter).some(Boolean)} onClick={() => onChange({})}>Clear filters</Button>
    </div>
  );
}
