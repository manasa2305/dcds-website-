"use client";

import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { useEvents, useStaff } from "@/lib/hooks/queries";
import type { StaffMember } from "@/types";
import { Badge } from "../ui/Badge";
import { Button, IconButton } from "../ui/Button";
import { Card } from "../ui/Card";
import { Empty, Loaded } from "../ui/States";
import { Table, type Column } from "../ui/Table";
import { StaffForm } from "./StaffForm";

export function StaffSection() {
  const staff = useStaff();
  const { data: events = [] } = useEvents();
  const [open, setOpen] = useState<{ member?: StaffMember }>();
  const columns: Column<StaffMember>[] = [
    { title: "Name", lead: true, sort: (m) => m.name, cell: (m) => <span className="font-semibold">{m.name}</span> },
    { title: "Email", sort: (m) => m.email, cell: (m) => m.email },
    { title: "Role", sort: (m) => m.role, cell: (m) => <Badge tone={m.role === "ADMIN" ? "solid" : "soft"}>{m.role === "ADMIN" ? "Admin" : "Organiser"}</Badge> },
    { title: "Events", cell: (m) => (m.role === "ADMIN" ? "All events" : events.filter((e) => m.assignedEventIds.includes(e.id)).map((e) => e.name).join(", ") || "None yet") },
    { title: "Actions", cell: (m) => <div className="flex justify-end"><IconButton label={`Edit ${m.name}`} onClick={() => setOpen({ member: m })}><Pencil size={17} /></IconButton></div> },
  ];
  return (
    <Card title="Organisers" note="Who can sign in, and which events they work on" flush action={<Button size="sm" onClick={() => setOpen({})}><Plus size={16} aria-hidden />Add organiser</Button>}>
      <Loaded query={staff}>{(list) => <Table caption="Organisers" columns={columns} rows={list} rowKey={(m) => m.id} empty={<Empty title="There are no organiser accounts yet." />} />}</Loaded>
      {open && <StaffForm member={open.member} events={events} onClose={() => setOpen(undefined)} />}
    </Card>
  );
}
