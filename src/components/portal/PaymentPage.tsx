"use client";

import { FileText, Upload } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { messageOf } from "@/lib/api";
import { portalApi, uploadReceipt } from "@/lib/api/portal";
import { usePayment, usePortalEvent, useSend } from "@/lib/hooks/portal";
import { formatDateTime, formatMoney, formatSize } from "@/lib/utils/format";
import { RECEIPT_MAX, RECEIPT_TYPES } from "@/lib/validations/portal";
import type { Payment, PortalEvent, Submission } from "@/types/portal";
import { Badge } from "../ops/ui/Badge";
import { Button, ButtonLink } from "../ops/ui/Button";
import { Card, PageHeader } from "../ops/ui/Card";
import { FormError, Input } from "../ops/ui/Input";
import { Empty, Loaded } from "../ops/ui/States";
import { useToast } from "../ops/ui/Toast";
import { Facts } from "./parts";
import { PaymentBadge } from "./labels";
import { PaymentFacts } from "./Events";

export const submissionLabels: Record<Submission["status"], readonly ["soft" | "outline" | "solid" | "strong", string]> = {
  PENDING: ["outline", "Being checked"], APPROVED: ["solid", "Approved"], REJECTED: ["strong", "Rejected"], SUPERSEDED: ["soft", "Replaced"],
};

function problemWith(file: File): string | undefined {
  if (!(file.type in RECEIPT_TYPES)) return "Choose a JPG, PNG or PDF file.";
  if (file.size > RECEIPT_MAX) return `This file is ${formatSize(file.size)}. The most is ${formatSize(RECEIPT_MAX)}.`;
  if (!file.size) return "This file is empty.";
}

function UploadForm({ event, payment, onDone }: { event: PortalEvent; payment: Payment; onDone: () => void }) {
  const [file, setFile] = useState<File>();
  const [problem, setProblem] = useState<string>();
  const [share, setShare] = useState(0);
  const toast = useToast();
  const again = payment.registration.paymentStatus === "REJECTED";
  const send = useSend((input: { file: File; reference: string }) => uploadReceipt(event.id, { ...input, again, onProgress: setShare }));
  const preview = useMemo(() => (file?.type.startsWith("image/") ? URL.createObjectURL(file) : undefined), [file]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const choose = (next: File | undefined) => {
    if (!next) return;
    const wrong = problemWith(next);
    setProblem(wrong);
    setFile(wrong ? undefined : next);
  };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (send.isPending) return;
    if (!file) return setProblem((was) => was ?? "Choose a file first.");
    setShare(0);
    setProblem(undefined);
    try {
      await send.mutateAsync({ file, reference: String(new FormData(e.currentTarget).get("reference") ?? "").trim() });
      toast("Receipt sent. The organisers will check it");
      onDone();
    } catch (error) {
      setProblem(messageOf(error));
    }
  };
  return (
    <form onSubmit={submit} noValidate method="post">
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); if (!send.isPending) choose(e.dataTransfer.files[0]); }}
        className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-card border-[1.5px] border-dashed border-edge p-6 text-center transition-colors focus-within:border-obsidian hover:border-obsidian hover:bg-studio"
      >
        <input type="file" name="receipt" accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" disabled={send.isPending} onChange={(e) => choose(e.target.files?.[0])} className="sr-only" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {preview ? <img src={preview} alt="Preview of your receipt" className="max-h-64 rounded-field" /> : file ? <FileText size={36} strokeWidth={1.5} aria-hidden /> : <Upload size={28} strokeWidth={1.8} aria-hidden />}
        {file ? <span className="max-w-full [overflow-wrap:anywhere]"><span className="font-medium">{file.name}</span> <span className="text-muted">{formatSize(file.size)}</span><span className="link mt-1 block text-sm">Choose another file</span></span>
        : <span><span className="font-medium">Choose your receipt</span><span className="block text-sm text-muted">Or drop it here. JPG, PNG or PDF, up to {formatSize(RECEIPT_MAX)}.</span></span>}
      </label>
      <Input label="Transaction reference (optional)" name="reference" autoComplete="off" maxLength={80} className="mt-5" hint="The UPI or bank reference number. Never enter a PIN, password or card number." />
      {send.isPending && (
        <div className="mt-5">
          <div role="progressbar" aria-label="Upload" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} className="h-2 overflow-hidden rounded-full bg-wash"><div className="h-full bg-obsidian transition-[width]" style={{ width: `${share * 100}%` }} /></div>
          <p className="mt-2 text-sm text-muted">{share < 1 ? `${Math.round(share * 100)}% sent` : "Checking and saving"}</p>
        </div>
      )}
      <FormError>{problem}</FormError>
      <Button type="submit" size="lg" className="mt-6" pending={send.isPending && "Sending"}>{again ? "Send new receipt" : payment.submissions.length ? "Replace receipt" : "Send receipt"}</Button>
    </form>
  );
}

/** The tab is opened by the click itself, because browsers block one that opens a moment later. */
export function ReceiptButton({ paymentId }: { paymentId: string }) {
  const [problem, setProblem] = useState<string>();
  return (
    <>
      <button type="button" className="link text-sm font-medium" onClick={async () => {
        setProblem(undefined);
        const tab = window.open("", "_blank");
        try {
          const { url } = await portalApi.receipt(paymentId);
          if (tab) {
            tab.opener = null;
            tab.location.href = url;
          }
        } catch (error) {
          tab?.close();
          setProblem(messageOf(error));
        }
      }}>View file</button>
      {problem && <span role="alert" className="block text-sm">{problem}</span>}
    </>
  );
}

function State({ payment }: { payment: Payment }) {
  const { registration, submissions: [latest] } = payment;
  const [title, text] =
    registration.registrationStatus === "CANCELLED" ? ["This registration was cancelled", "Contact the organisers if you think that's a mistake."]
    : registration.paymentStatus === "NOT_REQUIRED" ? ["No payment is required", "There is nothing to pay here for this event."]
    : registration.paymentStatus === "APPROVED" ? ["Your payment is approved", "Your ticket is ready."]
    : registration.paymentStatus === "REJECTED" ? ["Your receipt wasn't accepted", latest?.rejectionReason ?? ""]
    : latest ? ["Pending verification", "The organisers are checking your receipt. You'll get a notification here as soon as they have decided."]
    : ["Send your payment receipt", "Pay with the details on this page, then upload the receipt."];
  return (
    <Card className={registration.paymentStatus === "REJECTED" ? "shadow-[inset_0_0_0_2px_var(--color-obsidian)]" : undefined}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div><h2 className="text-xl font-semibold">{title}</h2><p className="mt-1.5 max-w-[60ch] [overflow-wrap:anywhere] whitespace-pre-line">{text}</p></div>
        <PaymentBadge registration={registration} hasReceipt={Boolean(latest)} />
      </div>
      <div className="mt-5">
        <Facts items={[
          ["Registration number", registration.registrationNumber],
          latest && ["Receipt sent", formatDateTime(latest.uploadedAt)],
          latest?.reviewedAt ? ["Checked", formatDateTime(latest.reviewedAt)] : null,
        ]} />
      </div>
      {registration.qrToken && <ButtonLink href={`/portal/my-events/${registration.eventId}`} className="mt-6">Open my ticket</ButtonLink>}
    </Card>
  );
}

export function PaymentScreen({ eventId }: { eventId: string }) {
  const event = usePortalEvent(eventId);
  const payment = usePayment(eventId);
  const [replacing, setReplacing] = useState(false);
  return (
    <Loaded query={event}>
      {(e) => (
        <>
          <PageHeader title="Payment" lead={e.name}><ButtonLink variant="secondary" href={`/portal/my-events/${e.id}`}>Back to the event</ButtonLink></PageHeader>
          <Loaded query={payment}>
            {(p) => {
              const waiting = p.registration.paymentStatus === "PENDING" && p.submissions.length > 0;
              const due = p.registration.registrationStatus !== "CANCELLED" && ["PENDING", "REJECTED"].includes(p.registration.paymentStatus);
              return (
                <div className="grid items-start gap-4 lg:grid-cols-[1.4fr_1fr]">
                  <div className="min-w-0 space-y-4">
                    <State payment={p} />
                    {due && !p.canUpload && <Card><Empty className="m-0" title={p.reason ?? ""} /></Card>}
                    {p.canUpload && (!waiting || replacing) && <Card title={waiting ? "Replace your receipt" : p.registration.paymentStatus === "REJECTED" ? "Send a new receipt" : "Your receipt"}><UploadForm event={e} payment={p} onDone={() => setReplacing(false)} /></Card>}
                    {p.canUpload && waiting && !replacing && <Button variant="secondary" onClick={() => setReplacing(true)}>Sent the wrong file? Replace it</Button>}
                    {p.submissions.length > 0 && (
                      <Card title="Receipts you sent">
                        <ul className="-my-3">
                          {p.submissions.map((s) => (
                            <li key={s.id} className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-b border-line py-3.5 last:border-0">
                              <div className="min-w-0 [overflow-wrap:anywhere]">
                                <p className="font-medium">{s.receiptName}</p>
                                <p className="text-sm text-muted">{[formatDateTime(s.uploadedAt), formatSize(s.receiptSize), s.paymentReference && `Reference ${s.paymentReference}`].filter(Boolean).join(" · ")}</p>
                                {s.rejectionReason && <p className="mt-1 text-sm">{s.rejectionReason}</p>}
                                <ReceiptButton paymentId={s.id} />
                              </div>
                              <Badge tone={submissionLabels[s.status][0]}>{submissionLabels[s.status][1]}</Badge>
                            </li>
                          ))}
                        </ul>
                      </Card>
                    )}
                  </div>
                  {p.registration.paymentStatus !== "NOT_REQUIRED" && <Card title={due ? "How to pay" : "Payment"}>{due ? <PaymentFacts event={e} amount={p.registration.amountDue} /> : <p>{formatMoney(p.registration.amountDue)}</p>}</Card>}
                </div>
              );
            }}
          </Loaded>
        </>
      )}
    </Loaded>
  );
}
