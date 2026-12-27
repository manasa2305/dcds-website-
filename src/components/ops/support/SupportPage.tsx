"use client";

import Link from "next/link";
import { useState } from "react";
import { statusOptions, TicketBadge } from "@/components/portal/support/shared";
import { options, words } from "@/components/portal/labels";
import { isMock } from "@/lib/api";
import { useQueue } from "@/lib/hooks/support";
import { can } from "@/lib/permissions";
import { formatDateTime } from "@/lib/utils/format";
import { ticketPriorities, type OpsTicket } from "@/types/support";
import { StatStrip } from "../dashboard/StatCard";
import { useUser } from "../layout/OpsShell";
import { LiveOnly } from "../portal/PaymentsPage";
import { Badge } from "../ui/Badge";
import { ButtonLink } from "../ui/Button";
import { Card, PageHeader } from "../ui/Card";
import { SearchInput } from "../ui/Input";
import { Select } from "../ui/Select";
import { Empty, Loaded } from "../ui/States";
import { Table, type Column } from "../ui/Table";

export function PriorityMark({ priority }: { priority: OpsTicket["priority"] }) {
  return <Badge tone={({ LOW: "soft", NORMAL: "outline", HIGH: "strong", URGENT: "solid" } as const)[priority]}>{words(priority)}</Badge>;
}
const active = (t: OpsTicket) => t.status !== "RESOLVED" && t.status !== "CLOSED";
const orders = { updated: (a: OpsTicket, b: OpsTicket) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt), newest: (a: OpsTicket, b: OpsTicket) => Date.parse(b.createdAt) - Date.parse(a.createdAt), oldest: (a: OpsTicket, b: OpsTicket) => Date.parse(a.createdAt) - Date.parse(b.createdAt) };

const columns: Column<OpsTicket>[] = [
  { title: "Ticket", lead: true, cell: (t) => (
    <Link href={`/ops/support/${t.id}`} className="block"><span className="link font-semibold [overflow-wrap:anywhere]">{t.subject}</span><span className="block text-sm text-muted">{t.ticketNumber}{active(t) && t.lastMessageFrom === "USER" ? ", waiting for an answer" : ""}</span></Link>
  ) },
  { title: "From", cell: (t) => <span className="[overflow-wrap:anywhere]">{t.requesterName}<span className="block text-sm text-muted">{t.contactEmail}</span></span> },
  { title: "Category", spare: true, cell: (t) => t.categoryName },
  { title: "Status", cell: (t) => <TicketBadge status={t.status} /> },
  { title: "Priority", cell: (t) => <PriorityMark priority={t.priority} /> },
  { title: "Assigned to", cell: (t) => t.assignedAgentName ?? <span className="text-muted">Nobody</span> },
  { title: "Created", spare: true, cell: (t) => formatDateTime(t.createdAt) },
  { title: "Updated", cell: (t) => formatDateTime(t.updatedAt) },
];

export function SupportPage() {
  const user = useUser();
  const query = useQueue();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("active");
  const [category, setCategory] = useState("");
  const [priority, setPriority] = useState("");
  const [agent, setAgent] = useState("");
  const [order, setOrder] = useState<keyof typeof orders>("updated");
  if (isMock) return <LiveOnly title="Support" />;
  return (
    <>
      <PageHeader title="Support" lead="Tickets from participants.">{can(user, "support:manage") && <ButtonLink variant="secondary" href="/ops/support/settings">Manage support</ButtonLink>}</PageHeader>
      <Loaded query={query}>
        {({ tickets, handles }) => {
          if (!handles) return <Card><Empty title="You don't handle any support tickets yet.">An admin can give you categories, or a single ticket.</Empty></Card>;
          const wanted = search.trim().toLowerCase();
          const agents = new Map(tickets.flatMap((t) => (t.assignedAgentId ? [[t.assignedAgentId, t.assignedAgentName ?? "Unknown"] as const] : [])));
          const shown = tickets.filter((t) => (!status || (status === "active" ? active(t) : t.status === status)) && (!category || t.categoryId === category) && (!priority || t.priority === priority)
            && (!agent || (agent === "none" ? !t.assignedAgentId : t.assignedAgentId === agent)) && [t.ticketNumber, t.subject, t.requesterName, t.contactEmail].some((text) => text.toLowerCase().includes(wanted))).sort(orders[order]);
          const count = (test: (t: OpsTicket) => boolean) => tickets.filter(test).length;
          return (
            <div className="space-y-4">
              <StatStrip stats={[{ label: "Open", value: count((t) => t.status === "OPEN") }, { label: "In progress", value: count((t) => t.status === "IN_PROGRESS") }, { label: "Waiting for user", value: count((t) => t.status === "WAITING_FOR_USER") }, { label: "Assigned to nobody", value: count((t) => active(t) && !t.assignedAgentId) }, { label: "Assigned to you", value: count((t) => active(t) && t.assignedAgentId === user.id) }]} />
              <Card title="Tickets" flush>
                <div className="flex flex-wrap items-end gap-4 px-6 pt-2 pb-5">
                  <SearchInput label="Find a ticket" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full sm:w-60" />
                  <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)} options={[["active", "Not finished"], ["", "All"], ...statusOptions]} className="min-w-36 max-sm:flex-1" />
                  <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)} options={[["", "All"], ...new Map(tickets.map((t) => [t.categoryId, t.categoryName]))]} className="min-w-36 max-sm:flex-1" />
                  <Select label="Priority" value={priority} onChange={(e) => setPriority(e.target.value)} options={[["", "All"], ...options(ticketPriorities)]} className="min-w-28 max-sm:flex-1" />
                  <Select label="Assigned to" value={agent} onChange={(e) => setAgent(e.target.value)} options={[["", "Anyone"], ["none", "Nobody"], ...agents]} className="min-w-36 max-sm:flex-1" />
                  <Select label="Sort by" value={order} onChange={(e) => setOrder(e.target.value as keyof typeof orders)} options={[["updated", "Last updated"], ["newest", "Newest"], ["oldest", "Oldest"]]} className="min-w-36 max-sm:flex-1" />
                </div>
                <Table caption="Tickets" columns={columns} rows={shown} rowKey={(t) => t.id} empty={<Empty title={tickets.length ? "No tickets match." : "No tickets yet."} />} />
              </Card>
            </div>
          );
        }}
      </Loaded>
    </>
  );
}
