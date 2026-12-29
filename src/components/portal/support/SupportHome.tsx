"use client";

import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useSupportHome, useTickets } from "@/lib/hooks/support";
import { formatDateTime } from "@/lib/utils/format";
import type { Ticket } from "@/types/support";
import { Badge } from "../../ops/ui/Badge";
import { ButtonLink } from "../../ops/ui/Button";
import { Card, PageHeader } from "../../ops/ui/Card";
import { SearchInput } from "../../ops/ui/Input";
import { Select } from "../../ops/ui/Select";
import { Empty, Loaded } from "../../ops/ui/States";
import { Table, type Column } from "../../ops/ui/Table";
import { Sticker, WithSticker } from "../Stickers";
import { statusOptions, TicketBadge } from "./shared";

const columns: Column<Ticket>[] = [
  { title: "Ticket", lead: true, cell: (t) => (
    <Link href={`/portal/support/tickets/${t.id}`} className="block">
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="link font-semibold [overflow-wrap:anywhere]">{t.subject}</span>{t.hasNewReply && <Badge tone="solid">New reply</Badge>}</span>
      <span className="block text-sm text-muted">{t.ticketNumber}</span>
    </Link>
  ) },
  { title: "Category", cell: (t) => t.categoryName },
  { title: "Status", cell: (t) => <TicketBadge own status={t.status} /> },
  { title: "Created", cell: (t) => formatDateTime(t.createdAt) },
  { title: "Updated", cell: (t) => formatDateTime(t.updatedAt) },
];

export function SupportHome() {
  const home = useSupportHome();
  const tickets = useTickets();
  return (
    <>
      <div className="flex items-end justify-between gap-10">
      <div className="min-w-0 flex-1">
      <PageHeader title="Help & Support" lead="Choose what your problem is about and tell us what happened. The support team answers here, and you can follow your ticket at any time.">
        <ButtonLink href="/portal/support/tickets" variant="secondary">My tickets</ButtonLink>
        <ButtonLink href="/portal/support/new">Submit a ticket</ButtonLink>
      </PageHeader>
      </div>
      <Sticker name="peer" eager sizes="220px" className="relative -mt-4 -mb-9 h-auto w-52 shrink-0 rotate-6 max-md:hidden" />
      </div>
      <div className="space-y-4">
        <Card title="What do you need help with?" flush>
          <Loaded query={home}>
            {({ categories }) => categories.length ? (
              <ul className="mt-2 border-t border-line">
                {categories.map((c) => (
                  <li key={c.id} className="border-b border-line last:border-0">
                    <Link href={`/portal/support/new?category=${encodeURIComponent(c.id)}`} className="flex items-center gap-4 px-6 py-4 transition-colors hover:bg-studio">
                      <span className="min-w-0 flex-1"><span className="block font-semibold">{c.name}</span><span className="block text-muted">{c.description}</span></span>
                      <ArrowRight size={20} aria-hidden className="shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : <Empty title="Support isn't open at the moment.">Ask the organisers in person or on their usual channels.</Empty>}
          </Loaded>
        </Card>
        {Boolean(tickets.data?.length) && (
          <Card title="Your latest tickets" flush action={<Link href="/portal/support/tickets" className="link text-sm">All my tickets</Link>}>
            <Table caption="Your latest tickets" columns={columns} rows={tickets.data!.slice(0, 3)} rowKey={(t) => t.id} empty={null} />
          </Card>
        )}
      </div>
    </>
  );
}

export function MyTickets() {
  const query = useTickets();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState<"updatedAt" | "createdAt">("updatedAt");
  const wanted = search.trim().toLowerCase();
  return (
    <>
      <PageHeader title="My tickets"><ButtonLink href="/portal/support/new">Submit a ticket</ButtonLink></PageHeader>
      <Card flush className="[&>div]:pt-0!">
        <Loaded query={query}>
          {(all) => {
            if (!all.length) return <div className="p-6"><WithSticker name="peer"><Empty className="m-0" title="You haven't sent a ticket yet." action={<ButtonLink size="sm" href="/portal/support">Get help</ButtonLink>} /></WithSticker></div>;
            const shown = all.filter((t) => (!status || t.status === status) && (!category || t.categoryId === category) && `${t.ticketNumber} ${t.subject}`.toLowerCase().includes(wanted)).sort((a, b) => Date.parse(b[sort]) - Date.parse(a[sort]));
            return (
              <>
                <div className="flex flex-wrap items-end gap-4 px-6 pt-5 pb-5">
                  <SearchInput label="Number or subject" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full sm:w-64" />
                  <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)} options={[["", "All"], ...statusOptions.map(([value, name]) => [value, value === "WAITING_FOR_USER" ? "Waiting for you" : name] as const)]} className="min-w-36 max-sm:flex-1" />
                  <Select label="Category" value={category} onChange={(e) => setCategory(e.target.value)} options={[["", "All"], ...new Map(all.map((t) => [t.categoryId, t.categoryName]))]} className="min-w-36 max-sm:flex-1" />
                  <Select label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} options={[["updatedAt", "Latest update"], ["createdAt", "Newest"]]} className="min-w-36 max-sm:flex-1" />
                </div>
                <Table caption="My tickets" columns={columns} rows={shown} rowKey={(t) => t.id} pageSize={15} empty={<Empty title="No tickets match." />} />
              </>
            );
          }}
        </Loaded>
      </Card>
    </>
  );
}
