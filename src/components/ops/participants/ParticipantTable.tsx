"use client";

import { Eye, Pencil, Trash2 } from "lucide-react";
import { useMemo } from "react";
import type { Participant } from "@/types";
import { AttendanceStatus } from "../attendance/AttendanceStatus";
import { IconButton } from "../ui/Button";
import { Empty } from "../ui/States";
import { Table, type Column } from "../ui/Table";

type Act = (participant: Participant) => void;

export function ParticipantTable({ people, onView, onEdit, onDelete }: { people: Participant[]; onView: Act; onEdit?: Act; onDelete?: Act }) {
  const columns = useMemo<Column<Participant>[]>(
    () => [
      { title: "Name", lead: true, sort: (p) => p.name, cell: (p) => <button type="button" onClick={() => onView(p)} className="min-h-8 text-left font-semibold hover:underline max-md:text-lg">{p.name}</button> },
      { title: "Participant ID", sort: (p) => p.code, cell: (p) => <span className="whitespace-nowrap">{p.code}</span> },
      { title: "Registration number", sort: (p) => p.registrationNumber, cell: (p) => p.registrationNumber },
      { title: "Email", sort: (p) => p.email, spare: true, cell: (p) => p.email },
      { title: "Phone", spare: true, cell: (p) => <span className="whitespace-nowrap">{p.phone}</span> },
      { title: "College", sort: (p) => p.college, spare: true, cell: (p) => p.college },
      { title: "Attendance", sort: (p) => (p.attendance ? 0 : 1), cell: (p) => <AttendanceStatus present={Boolean(p.attendance)} /> },
      {
        title: "Actions",
        cell: (p) => (
          <div className="flex justify-end max-md:-ml-3 max-md:w-full max-md:justify-start">
            <IconButton label={`View ${p.name}`} className="md:size-9" onClick={() => onView(p)}><Eye size={18} /></IconButton>
            {onEdit && <IconButton label={`Edit ${p.name}`} className="md:size-9" onClick={() => onEdit(p)}><Pencil size={17} /></IconButton>}
            {onDelete && <IconButton label={`Delete ${p.name}`} className="md:size-9" onClick={() => onDelete(p)}><Trash2 size={17} /></IconButton>}
          </div>
        ),
      },
    ],
    [onView, onEdit, onDelete],
  );
  return <Table caption="Participants" columns={columns} rows={people} rowKey={(p) => p.id} empty={<Empty title="Nobody matches these filters.">Clear the search or choose another status.</Empty>} />;
}
