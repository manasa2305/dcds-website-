"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { z } from "zod";
import { options, words } from "@/components/portal/labels";
import { Facts } from "@/components/portal/parts";
import { Conversation, FilePicker, statusNames, statusOptions, TicketBadge } from "@/components/portal/support/shared";
import { isMock, messageOf } from "@/lib/api";
import { sendFiles, supportApi } from "@/lib/api/support";
import { useSend } from "@/lib/hooks/portal";
import { useOpsTicket, useSupportAgents } from "@/lib/hooks/support";
import { useForm } from "@/lib/hooks/useForm";
import { can } from "@/lib/permissions";
import { formatDateTime } from "@/lib/utils/format";
import { replyInput } from "@/lib/validations/support";
import { ticketPriorities, type OpsTicketDetail, type TicketStatus } from "@/types/support";
import { useUser } from "../layout/OpsShell";
import { LiveOnly } from "../portal/PaymentsPage";
import { Button } from "../ui/Button";
import { Card, PageHeader } from "../ui/Card";
import { FormError, Textarea } from "../ui/Input";
import { Select } from "../ui/Select";
import { Loaded } from "../ui/States";
import { useToast } from "../ui/Toast";

const schema = replyInput.pick({ message: true }).extend({ then: z.string().default("") });

function Answer({ detail: { ticket, maxFiles, maxFileMb }, onSent }: { detail: OpsTicketDetail; onSent: (problems: string[]) => void }) {
  const closed = ticket.status === "CLOSED";
  const [note, setNote] = useState(closed);
  const [files, setFiles] = useState<File[]>([]);
  const toast = useToast();
  const requestId = useRef<string>(undefined);
  const internal = note || closed;
  const send = useSend(async ({ message, then }: { message: string; then: string }) => {
    requestId.current ??= crypto.randomUUID();
    const { id } = await supportApi.answer(ticket.id, { requestId: requestId.current, message, internal, status: internal ? null : then || null });
    return sendFiles("ops", ticket.id, id, files);
  });
  const { errors, failure, pending, formProps } = useForm(schema, async (values) => {
    const problems = await send.mutateAsync(values);
    toast(internal ? "Note added" : "Reply sent");
    onSent(problems);
  });
  const changed = () => { requestId.current = undefined; };
  return (
    <Card title={internal ? "Internal note" : "Reply to the participant"} note={closed ? "This ticket is closed. To reply, change its status first." : undefined}>
      <form {...formProps} className="space-y-5">
        <fieldset className="flex flex-wrap gap-x-6 gap-y-1" disabled={pending}>
          <legend className="sr-only">What to write</legend>
          {([[false, "Public reply"], [true, "Internal note"]] as const).map(([value, label]) => (
            <label key={label} className="flex min-h-11 items-center gap-2.5"><input type="radio" name="kind" checked={internal === value} disabled={closed} onChange={() => { setNote(value); changed(); }} className="size-5 accent-obsidian" />{label}</label>
          ))}
        </fieldset>
        <Textarea label="Message" name="message" rows={5} maxLength={5000} error={errors.message} onChange={changed} hint={internal ? "Only organisers see this." : "The participant sees this, and is notified."} />
        {!internal && <Select label="Then set the status to" name="then" defaultValue="" onChange={changed} className="max-w-sm" options={[["", ticket.status === "OPEN" ? "In progress" : `Leave as it is (${statusNames[ticket.status].toLowerCase()})`], ["WAITING_FOR_USER", "Waiting for user, more information needed"], ["RESOLVED", "Resolved"]]} />}
        <FilePicker files={files} onChange={setFiles} maxFiles={maxFiles} maxFileMb={maxFileMb} disabled={pending} />
        <FormError>{failure}</FormError>
        <Button type="submit" pending={pending && "Sending"}>{internal ? "Add note" : "Send reply"}</Button>
      </form>
    </Card>
  );
}

function Manage({ ticket: t }: { ticket: OpsTicketDetail["ticket"] }) {
  const user = useUser();
  const admin = can(user, "support:manage");
  const agents = useSupportAgents(admin);
  const toast = useToast();
  const change = useSend((changes: object) => supportApi.change(t.id, changes));
  const save = (changes: object) => change.mutate(changes, { onSuccess: () => toast("Ticket changed") });
  const mine = t.assignedAgentId === user.id;
  // Someone who isn't in the list, because it hasn't loaded or they left, still shows.
  const people = [["", "Nobody"] as const, ...(agents.data ?? []).map((a) => [a.id, a.name] as const)];
  if (t.assignedAgentId && !people.some(([id]) => id === t.assignedAgentId)) people.push([t.assignedAgentId, t.assignedAgentName ?? "Unknown"]);
  return (
    <Card title="Manage">
      <div className="space-y-5">
        <Select label="Status" value={t.status} disabled={change.isPending} onChange={(e) => save({ status: e.target.value })} options={statusOptions} hint="The participant is told when this changes." />
        <Select label="Priority" value={t.priority} disabled={change.isPending} onChange={(e) => save({ priority: e.target.value })} options={options(ticketPriorities)} />
        {admin ? <Select label="Assigned to" value={t.assignedAgentId ?? ""} disabled={change.isPending} onChange={(e) => save({ assigneeId: e.target.value || null })} options={people} hint="Organisers can open every ticket assigned to them." />
        : <div><p className="mb-1.5 font-medium">Assigned to</p><p>{t.assignedAgentName ?? "Nobody"}</p>{(mine || !t.assignedAgentId) && <Button size="sm" variant="secondary" className="mt-3" pending={change.isPending && "Saving"} onClick={() => save({ assigneeId: mine ? null : user.id })}>{mine ? "Give it back" : "Take this ticket"}</Button>}</div>}
        <FormError>{change.error ? messageOf(change.error) : undefined}</FormError>
      </div>
    </Card>
  );
}

function past({ activityType: type, oldValue: was, newValue: now }: OpsTicketDetail["activity"][number]) {
  const status = (value: string | null) => statusNames[value as TicketStatus] ?? value;
  switch (type) {
    case "CREATED": return "Ticket submitted";
    case "STATUS_CHANGED": return `Status: ${status(was)} to ${status(now)}`;
    case "PRIORITY_CHANGED": return `Priority: ${words(was ?? "")} to ${words(now ?? "")}`;
    case "ASSIGNED": return now ? `Assigned to ${now}` : `No longer assigned to ${was}`;
    case "USER_REPLIED": return "Participant replied";
    case "SUPPORT_REPLIED": return "Support replied";
    case "NOTE_ADDED": return "Internal note added";
    default: return "File added";
  }
}

export function OpsTicketPage({ id }: { id: string }) {
  const query = useOpsTicket(id);
  const [sent, setSent] = useState(0);
  const [problems, setProblems] = useState<string[]>([]);
  if (isMock) return <LiveOnly title="Support" />;
  return (
    <>
      <p className="mb-5"><Link href="/ops/support" className="link text-sm">All tickets</Link></p>
      <Loaded query={query}>
        {(detail) => {
          const { ticket: t, answers, activity } = detail;
          return (
            <>
              <PageHeader title={t.subject} lead={t.ticketNumber}><TicketBadge status={t.status} /></PageHeader>
              <div className="grid items-start gap-4 lg:grid-cols-[1.7fr_1fr]">
                <div className="min-w-0 space-y-4">
                  <Card title="Conversation"><Conversation detail={detail} side="ops" /></Card>
                  {problems.length > 0 && <Card><FormError><span>It was sent, but some files weren&apos;t added.{problems.map((text) => <span key={text} className="mt-1 block font-normal [overflow-wrap:anywhere]">{text}</span>)}</span></FormError></Card>}
                  <Answer key={sent} detail={detail} onSent={(wrong) => { setProblems(wrong); setSent((n) => n + 1); }} />
                </div>
                <div className="min-w-0 space-y-4">
                  <Manage ticket={t} />
                  <Card title="Details"><Facts items={[["From", t.requesterName], ["Contact email", t.contactEmail], ["Category", t.categoryName], ...answers.map(({ label, value }) => [label, <span key={label} className="whitespace-pre-line">{value}</span>] as const), ["Created", formatDateTime(t.createdAt)], ["Updated", formatDateTime(t.updatedAt)]]} /></Card>
                  <Card title="History"><ol className="space-y-3">{activity.map((a) => <li key={a.id} className="[overflow-wrap:anywhere]">{past(a)}<span className="block text-sm text-muted">{formatDateTime(a.createdAt)}, {a.actorName ?? "automatically"}</span></li>)}</ol></Card>
                </div>
              </div>
            </>
          );
        }}
      </Loaded>
    </>
  );
}
