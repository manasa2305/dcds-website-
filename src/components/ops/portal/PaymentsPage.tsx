"use client";

import { FileText } from "lucide-react";
import { useState } from "react";
import { submissionLabels } from "@/components/portal/PaymentPage";
import { Facts } from "@/components/portal/parts";
import { isMock } from "@/lib/api";
import { portalApi } from "@/lib/api/portal";
import { usePaymentDetail, usePayments, useSend } from "@/lib/hooks/portal";
import { useForm } from "@/lib/hooks/useForm";
import { formatDateTime, formatMoney, formatSize } from "@/lib/utils/format";
import { rejectInput } from "@/lib/validations/portal";
import type { OpsPayment, OpsPayments } from "@/types/portal";
import { StatStrip } from "../dashboard/StatCard";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card, PageHeader } from "../ui/Card";
import { FormError, SearchInput, Textarea } from "../ui/Input";
import { ConfirmDialog, Modal, ModalActions } from "../ui/Modal";
import { Select } from "../ui/Select";
import { Empty, Loaded } from "../ui/States";
import { Table, type Column } from "../ui/Table";
import { useToast } from "../ui/Toast";

/** Demo mode has no participants with accounts, so there is nothing truthful to show on the portal's pages. */
export function LiveOnly({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <Card><Empty title="This page needs the live server.">The site is running on demo data. Set NEXT_PUBLIC_API_MODE to live to use it.</Empty></Card>
    </>
  );
}

function Status({ status }: { status: OpsPayment["status"] }) {
  const [tone, label] = submissionLabels[status];
  return <Badge tone={tone}>{status === "PENDING" ? "To check" : label}</Badge>;
}

function Reject({ payment, onBack, onDone }: { payment: OpsPayment; onBack: () => void; onDone: () => void }) {
  const toast = useToast();
  const send = useSend((reason: string) => portalApi.reject(payment.id, reason));
  const { errors, failure, pending, formProps } = useForm(rejectInput, async ({ reason }) => {
    await send.mutateAsync(reason);
    toast(`Receipt from ${payment.fullName} rejected`);
    onDone();
  });
  return (
    <Modal title="Reject this receipt" onClose={onBack} busy={pending}>
      <form {...formProps}>
        <p className="mb-5">{payment.fullName} is told why, and can send a new receipt.</p>
        <Textarea label="Reason" name="reason" rows={4} error={errors.reason} hint="For example: the amount is 200, but the fee is 300." />
        <FormError>{failure}</FormError>
        <ModalActions><Button variant="secondary" onClick={onBack} disabled={pending}>Cancel</Button><Button type="submit" pending={pending && "Rejecting"}>Reject receipt</Button></ModalActions>
      </form>
    </Modal>
  );
}

function Review({ id, onClose }: { id: string; onClose: () => void }) {
  const query = usePaymentDetail(id);
  const toast = useToast();
  const [step, setStep] = useState<"approve" | "reject">();
  const approve = useSend(() => portalApi.approve(id));
  const payment = query.data?.payment;
  if (step === "reject" && payment) return <Reject payment={payment} onBack={() => setStep(undefined)} onDone={onClose} />;
  if (step === "approve" && payment) {
    return (
      <ConfirmDialog title="Approve this payment?" confirm="Approve payment" working="Approving" pending={approve.isPending} error={approve.error} onClose={() => setStep(undefined)}
        onConfirm={() => approve.mutate(undefined, { onSuccess: () => { toast(`${payment.fullName} is confirmed`); onClose(); } })}>
        <p>This confirms that {formatMoney(payment.amount)} from {payment.fullName} has arrived. Their registration {payment.registrationNumber} is confirmed and they get their QR pass. It can&apos;t be undone here.</p>
      </ConfirmDialog>
    );
  }
  return (
    <Modal title="Payment receipt" side onClose={onClose}>
      <Loaded query={query}>
        {({ payment: p, history, receiptUrl }) => (
          <div className="space-y-7">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xl font-semibold">{p.fullName}</p><p className="text-muted">{p.eventName}</p></div><Status status={p.status} /></div>
            <a href={receiptUrl} target="_blank" rel="noreferrer noopener" className="block overflow-hidden rounded-card border border-line hover:border-obsidian">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {p.receiptType.startsWith("image/") ? <img src={receiptUrl} alt={`Receipt from ${p.fullName}`} referrerPolicy="no-referrer" className="max-h-[28rem] w-full bg-studio object-contain" /> : <span className="flex items-center justify-center gap-3 p-10 font-medium"><FileText aria-hidden />Open the PDF</span>}
              <span className="flex flex-wrap justify-between gap-x-4 border-t border-line px-4 py-2.5 text-sm"><span className="[overflow-wrap:anywhere]">{p.receiptName}</span><span className="text-muted">{formatSize(p.receiptSize)}, opens in a new tab</span></span>
            </a>
            <Facts items={[
              ["Amount due", <strong key="a" className="font-semibold">{formatMoney(p.amount)}</strong>], ["Reference", p.paymentReference ?? "None given"], ["Registration", p.registrationNumber],
              p.email !== null && ["Email", p.email], p.phone !== null && ["Phone", p.phone], ["Sent", formatDateTime(p.uploadedAt)],
              p.reviewedAt !== null && ["Checked", `${formatDateTime(p.reviewedAt)}${p.reviewedByName ? ` by ${p.reviewedByName}` : ""}`], p.rejectionReason !== null && ["Reason", p.rejectionReason],
            ]} />
            {p.status === "PENDING" && (p.registrationStatus === "CANCELLED" ? <p>This registration was cancelled, so its receipt can&apos;t be approved.</p> : <div className="flex flex-wrap gap-3"><Button onClick={() => setStep("approve")}>Approve</Button><Button variant="secondary" onClick={() => setStep("reject")}>Reject</Button></div>)}
            {history.length > 1 && (
              <section><h3 className="font-semibold">Every receipt for this registration</h3>
                <ul className="mt-2">{history.map((h) => <li key={h.id} className="flex items-start justify-between gap-4 border-b border-line py-2.5 last:border-0"><span className="text-sm">{formatDateTime(h.uploadedAt)}{h.rejectionReason && <span className="block text-muted">{h.rejectionReason}</span>}</span><Status status={h.status} /></li>)}</ul>
              </section>
            )}
          </div>
        )}
      </Loaded>
    </Modal>
  );
}

type Waiting = OpsPayments["awaiting"][number];
function Awaiting({ rows }: { rows: Waiting[] }) {
  const [open, setOpen] = useState<Waiting>();
  const toast = useToast();
  const cancel = useSend((row: Waiting) => portalApi.cancelRegistration(row.eventId, row.registrationId));
  const columns: Column<Waiting>[] = [
    { title: "Name", lead: true, sort: (r) => r.fullName, cell: (r) => <><span className="font-semibold">{r.fullName}</span><span className="block text-sm text-muted">{r.registrationNumber}</span></> },
    { title: "Contact", cell: (r) => <span className="[overflow-wrap:anywhere]">{r.email}<span className="block text-sm text-muted">{r.phone}</span></span> },
    { title: "Event", sort: (r) => r.eventName, cell: (r) => r.eventName },
    { title: "Amount", numeric: true, sort: (r) => r.amountDue, cell: (r) => formatMoney(r.amountDue) },
    { title: "Registered", sort: (r) => r.createdAt, cell: (r) => formatDateTime(r.createdAt) },
    { title: "Actions", cell: (r) => <div className="flex justify-end"><Button size="sm" variant="secondary" onClick={() => { cancel.reset(); setOpen(r); }}>Cancel registration</Button></div> },
  ];
  return (
    <Card title="Waiting for a receipt" note="They hold a place, but haven't sent a receipt yet." flush>
      <Table caption="Waiting for a receipt" columns={columns} rows={rows} rowKey={(r) => r.registrationId} empty={null} />
      {open && (
        <ConfirmDialog title="Cancel this registration?" confirm="Cancel registration" working="Cancelling" pending={cancel.isPending} error={cancel.error} onClose={() => setOpen(undefined)}
          onConfirm={() => cancel.mutate(open, { onSuccess: () => { toast(`Registration of ${open.fullName} cancelled`); setOpen(undefined); } })}>
          <p>{open.fullName} loses their place at {open.eventName}, and it becomes free for someone else. They are told in the portal.</p>
        </ConfirmDialog>
      )}
    </Card>
  );
}

export function PaymentsPage() {
  const query = usePayments();
  const [event, setEvent] = useState("");
  const [status, setStatus] = useState("PENDING");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<string>();
  if (isMock) return <LiveOnly title="Payments" />;
  const columns: Column<OpsPayment>[] = [
    { title: "Name", lead: true, sort: (p) => p.fullName, cell: (p) => <><span className="font-semibold">{p.fullName}</span><span className="block text-sm text-muted">{p.registrationNumber}</span></> },
    { title: "Contact", spare: true, cell: (p) => <span className="[overflow-wrap:anywhere]">{p.email}<span className="block text-sm text-muted">{p.phone}</span></span> },
    { title: "Event", sort: (p) => p.eventName, cell: (p) => p.eventName },
    { title: "Amount", numeric: true, sort: (p) => p.amount, cell: (p) => formatMoney(p.amount) },
    { title: "Sent", sort: (p) => p.uploadedAt, cell: (p) => formatDateTime(p.uploadedAt) },
    { title: "Status", sort: (p) => p.status, cell: (p) => <Status status={p.status} /> },
    { title: "Actions", cell: (p) => <div className="flex justify-end"><Button size="sm" variant={p.status === "PENDING" ? "primary" : "secondary"} onClick={() => setOpen(p.id)}>{p.status === "PENDING" ? "Check" : "View"}<span className="sr-only"> receipt from {p.fullName}</span></Button></div> },
  ];
  return (
    <>
      <PageHeader title="Payments" lead="Compare each receipt with the account it was paid to, then approve or reject it." />
      <Loaded query={query}>
        {({ payments, awaiting, totals, byEvent }) => {
          const wanted = search.trim().toLowerCase();
          const shown = payments.filter((p) => (!event || p.eventId === event) && (!status || p.status === status) && [p.fullName, p.email, p.phone, p.registrationNumber, p.paymentReference].some((text) => text?.toLowerCase().includes(wanted)));
          const waiting = awaiting.filter((a) => (!event || a.eventId === event) && [a.fullName, a.email, a.phone, a.registrationNumber].some((text) => text?.toLowerCase().includes(wanted)));
          return (
            <div className="space-y-4">
              <StatStrip stats={[{ label: "To check", value: totals.pending }, { label: "Approved", value: totals.approved }, { label: "Rejected", value: totals.rejected }, { label: "Receipts in all", value: totals.total }, { label: "No receipt yet", value: awaiting.length }]} />
              <Card title="Receipts" flush>
                <div className="flex flex-wrap items-end gap-4 px-6 pt-2 pb-5">
                  <SearchInput label="Find a payment" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full sm:w-64" />
                  <Select label="Event" value={event} onChange={(e) => setEvent(e.target.value)} options={[["", "All events"], ...byEvent.map((e) => [e.eventId, e.eventName] as const)]} className="min-w-40 max-sm:flex-1" />
                  <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)} options={[["PENDING", "To check"], ["APPROVED", "Approved"], ["REJECTED", "Rejected"], ["SUPERSEDED", "Replaced"], ["", "All"]]} className="min-w-36 max-sm:flex-1" />
                </div>
                <Table caption="Receipts" columns={columns} rows={shown} rowKey={(p) => p.id} empty={<Empty title={status === "PENDING" && !search ? "Nothing to check." : "No receipts match."}>{payments.length ? undefined : "Receipts appear here as soon as participants send them."}</Empty>} />
              </Card>
              {waiting.length > 0 && <Awaiting rows={waiting} />}
              {byEvent.length > 0 && (
                <Card title="By event" flush>
                  <Table caption="Payments by event" rows={byEvent} rowKey={(e) => e.eventId} empty={null} columns={[
                    { title: "Event", lead: true, sort: (e) => e.eventName, cell: (e) => <span className="font-semibold">{e.eventName}</span> },
                    { title: "To check", numeric: true, sort: (e) => e.pending, cell: (e) => e.pending }, { title: "Approved", numeric: true, sort: (e) => e.approved, cell: (e) => e.approved },
                    { title: "Rejected", numeric: true, sort: (e) => e.rejected, cell: (e) => e.rejected }, { title: "No receipt yet", numeric: true, sort: (e) => e.awaiting, cell: (e) => e.awaiting },
                    { title: "Amount approved", numeric: true, sort: (e) => e.amountApproved, cell: (e) => formatMoney(e.amountApproved) },
                  ]} />
                </Card>
              )}
            </div>
          );
        }}
      </Loaded>
      {open && <Review id={open} onClose={() => setOpen(undefined)} />}
    </>
  );
}
