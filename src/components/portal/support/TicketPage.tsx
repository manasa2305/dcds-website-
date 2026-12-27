"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { sendFiles, supportApi } from "@/lib/api/support";
import { useSend } from "@/lib/hooks/portal";
import { useTicket } from "@/lib/hooks/support";
import { useForm } from "@/lib/hooks/useForm";
import { formatDateTime } from "@/lib/utils/format";
import { replyInput } from "@/lib/validations/support";
import type { TicketDetail, TicketStatus } from "@/types/support";
import { Button, ButtonLink } from "../../ops/ui/Button";
import { Card, PageHeader } from "../../ops/ui/Card";
import { FormError, Textarea } from "../../ops/ui/Input";
import { Loaded } from "../../ops/ui/States";
import { useToast } from "../../ops/ui/Toast";
import { Facts } from "../parts";
import { Conversation, FilePicker, statusNames, TicketBadge } from "./shared";

const schema = replyInput.pick({ message: true });

function Reply({ detail: { ticket, maxFiles, maxFileMb }, onSent }: { detail: TicketDetail; onSent: (problems: string[]) => void }) {
  const [files, setFiles] = useState<File[]>([]);
  const toast = useToast();
  const requestId = useRef<string>(undefined);
  const send = useSend(async (message: string) => {
    requestId.current ??= crypto.randomUUID();
    const { id } = await supportApi.reply(ticket.id, { requestId: requestId.current, message });
    return sendFiles("portal", ticket.id, id, files);
  });
  const { errors, failure, pending, formProps } = useForm(schema, async ({ message }) => {
    const problems = await send.mutateAsync(message);
    toast("Reply sent");
    onSent(problems);
  });
  return (
    <Card title="Your reply" note={ticket.status === "CLOSED" || ticket.status === "RESOLVED" ? `This ticket is ${ticket.status.toLowerCase()}. A reply opens it again.` : undefined}>
      <form {...formProps} className="space-y-5">
        <Textarea label="Message" name="message" rows={5} maxLength={5000} error={errors.message} onChange={() => { requestId.current = undefined; }} />
        <FilePicker files={files} onChange={setFiles} maxFiles={maxFiles} maxFileMb={maxFileMb} disabled={pending} />
        <FormError>{failure}</FormError>
        <Button type="submit" pending={pending && "Sending"}>Send reply</Button>
      </form>
    </Card>
  );
}

const past = (type: string, value: string | null) =>
  type === "CREATED" ? "You submitted the ticket" : type === "USER_REPLIED" ? "You replied" : type === "SUPPORT_REPLIED" ? "Support replied" : `Status: ${value === "WAITING_FOR_USER" ? "Waiting for you" : statusNames[value as TicketStatus]}`;

export function TicketPage({ id }: { id: string }) {
  const query = useTicket(id);
  // Each reply that is sent starts an empty form.
  const [replies, setReplies] = useState(0);
  const [problems, setProblems] = useState<string[]>([]);
  return (
    <>
      <p className="mb-5"><Link href="/portal/support/tickets" className="link text-sm">My tickets</Link></p>
      <Loaded query={query}>
        {(detail) => {
          const { ticket: t, answers, activity } = detail;
          return (
            <>
              <PageHeader title={t.subject} lead={t.ticketNumber}><TicketBadge own status={t.status} /></PageHeader>
              <div className="grid items-start gap-4 lg:grid-cols-[1.7fr_1fr]">
                <div className="min-w-0 space-y-4">
                  <Card title="Conversation"><Conversation detail={detail} side="portal" /></Card>
                  {problems.length > 0 && <Card><FormError><span>Your reply was sent, but some files weren&apos;t added.{problems.map((text) => <span key={text} className="mt-1 block font-normal [overflow-wrap:anywhere]">{text}</span>)}</span></FormError></Card>}
                  {t.canReply ? <Reply key={replies} detail={detail} onSent={(wrong) => { setProblems(wrong); setReplies((n) => n + 1); }} />
                  : <Card title="This ticket is closed"><p className="mb-5">It can&apos;t be opened again. If you still need help, submit a new one.</p><ButtonLink href="/portal/support/new">Submit a ticket</ButtonLink></Card>}
                </div>
                <div className="min-w-0 space-y-4">
                  <Card title="Details"><Facts items={[["Category", t.categoryName], ...answers.map(({ label, value }) => [label, <span key={label} className="whitespace-pre-line">{value}</span>] as const), ["Contact email", t.contactEmail], ["Created", formatDateTime(t.createdAt)], ["Updated", formatDateTime(t.updatedAt)]]} /></Card>
                  <Card title="History"><ol className="space-y-3">{activity.map((a) => <li key={a.id}>{past(a.activityType, a.newValue)}<time dateTime={a.createdAt} className="block text-sm text-muted">{formatDateTime(a.createdAt)}</time></li>)}</ol></Card>
                </div>
              </div>
            </>
          );
        }}
      </Loaded>
    </>
  );
}
