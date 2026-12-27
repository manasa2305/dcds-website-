"use client";

import { useMemo, useRef, useState } from "react";
import { z } from "zod";
import { ApiError, messageOf } from "@/lib/api";
import { sendFiles, supportApi } from "@/lib/api/support";
import { useSend } from "@/lib/hooks/portal";
import { useSupportHome } from "@/lib/hooks/support";
import { useForm } from "@/lib/hooks/useForm";
import { formatDateTime, formatSize } from "@/lib/utils/format";
import { answerRule, ticketForm } from "@/lib/validations/support";
import type { SupportCategory, SupportField, Ticket } from "@/types/support";
import { Button, ButtonLink } from "../../ops/ui/Button";
import { Card, PageHeader } from "../../ops/ui/Card";
import { FormError, Input, Textarea } from "../../ops/ui/Input";
import { Select } from "../../ops/ui/Select";
import { Empty, Loaded } from "../../ops/ui/States";
import { Facts } from "../parts";
import { useProfile } from "../PortalShell";
import { FilePicker, TicketBadge } from "./shared";

const inputs = { TEXT: "text", EMAIL: "email", DATE: "date", NUMBER: "text" } as const;

function Question({ field, error }: { field: SupportField; error?: string }) {
  const shared = { name: `answer-${field.id}`, label: field.required ? field.label : `${field.label} (optional)`, hint: field.help ?? undefined, error, required: field.required };
  if (field.type === "LONG_TEXT") return <Textarea {...shared} rows={4} />;
  if (field.type === "SELECT") return <Select {...shared} options={[["", "Choose"], ...field.options.map((option) => [option, option] as const)]} />;
  return <Input {...shared} type={inputs[field.type]} inputMode={field.type === "NUMBER" ? "decimal" : undefined} autoComplete="off" />;
}

function Submitted({ ticket, problems }: { ticket: Ticket; problems: string[] }) {
  return (
    <div className="mx-auto max-w-3xl" role="status">
      <PageHeader title="Ticket submitted" lead="The support team has it. You can follow it and reply on its page." />
      <Card>
        <p className="text-muted">Your ticket number</p>
        <p className="figure mt-1 text-[clamp(1.6rem,6vw,2.4rem)]">{ticket.ticketNumber}</p>
        <div className="mt-6"><Facts items={[["Category", ticket.categoryName], ["Subject", ticket.subject], ["Status", <TicketBadge key="s" own status={ticket.status} />], ["Submitted", formatDateTime(ticket.createdAt)]]} /></div>
        {problems.length > 0 && <FormError><span>The ticket is saved, but some files weren&apos;t added. You can send them with a reply.{problems.map((text) => <span key={text} className="mt-1 block font-normal [overflow-wrap:anywhere]">{text}</span>)}</span></FormError>}
        <div className="mt-7 flex flex-wrap gap-3"><ButtonLink href={`/portal/support/tickets/${ticket.id}`}>View ticket</ButtonLink><ButtonLink variant="secondary" href="/portal/support">Back to support</ButtonLink></div>
      </Card>
    </div>
  );
}

function TicketForm({ categories, first, maxFiles, maxFileMb }: { categories: SupportCategory[]; first: string; maxFiles: number; maxFileMb: number }) {
  const me = useProfile();
  const [chosen, setChosen] = useState(first);
  const [files, setFiles] = useState<File[]>([]);
  const [review, setReview] = useState<Record<string, string>>();
  const [sent, setSent] = useState<{ ticket: Ticket; problems: string[] }>();
  // Stays the same when the same ticket is sent again, so an answer that got lost can't make two of it.
  const requestId = useRef<string>(undefined);
  // Set by the first click at once. The button is only disabled a moment later, which a double click is quicker than.
  const sending = useRef(false);
  const category = categories.find((c) => c.id === chosen);
  const schema = useMemo(() => ticketForm.extend({ categoryId: z.string().refine((id) => categories.some((c) => c.id === id), "Choose a category.") }).extend(Object.fromEntries((category?.fields ?? []).map((field) => [`answer-${field.id}`, answerRule(field)]))), [categories, category]);
  const { errors, formProps } = useForm(schema, async (values) => {
    requestId.current = undefined;
    setReview(values as Record<string, string>);
    window.scrollTo(0, 0);
  });
  const answers = (category?.fields ?? []).flatMap((field) => (review?.[`answer-${field.id}`] ? [[field, review[`answer-${field.id}`]!] as const] : []));
  const send = useSend(async () => {
    if (!review || !category) throw new ApiError("VALIDATION", "Fill in the form first.");
    requestId.current ??= crypto.randomUUID();
    const { subject, description, contactEmail } = review;
    const ticket = await supportApi.create({ requestId: requestId.current, categoryId: category.id, subject, description, contactEmail, answers: Object.fromEntries(answers.map(([field, value]) => [field.id, value])) });
    return { ticket, problems: await sendFiles("portal", ticket.id, undefined, files) };
  });

  if (sent) return <Submitted {...sent} />;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={review ? "Check your ticket" : "Submit a ticket"} lead={review ? "Nothing has been sent yet." : "Never write a password, PIN or card number here."} />
      {review && category && (
        <Card>
          <Facts items={[["Category", category.name], ["Subject", review.subject], ...answers.map(([field, value]) => [field.label, <span key={field.id} className="whitespace-pre-line">{value}</span>] as const), ["Description", <span key="d" className="whitespace-pre-line">{review.description}</span>], ["Contact email", review.contactEmail], ["Files", files.length ? files.map((file) => `${file.name} (${formatSize(file.size)})`).join(", ") : "None"]]} />
          <FormError>{send.error ? messageOf(send.error) : undefined}</FormError>
          <div className="mt-7 flex flex-wrap gap-3">
            <Button size="lg" pending={send.isPending && "Submitting"} onClick={() => {
              if (sending.current) return;
              sending.current = true;
              send.mutate(undefined, { onSuccess: (result) => { setSent(result); window.scrollTo(0, 0); }, onSettled: () => { sending.current = false; } });
            }}>Submit ticket</Button>
            <Button size="lg" variant="secondary" disabled={send.isPending} onClick={() => { send.reset(); setReview(undefined); }}>Change something</Button>
          </div>
        </Card>
      )}
      {/* Kept on the page while it is checked, so going back finds everything as it was. */}
      <Card className={review && "hidden"}>
        <form {...formProps} className="space-y-6">
          <Select label="Category" name="categoryId" value={chosen} onChange={(e) => setChosen(e.target.value)} error={errors.categoryId} hint={category?.description} options={[["", "Choose a category"], ...categories.map((c) => [c.id, c.name] as const)]} />
          <Input label="Subject" name="subject" maxLength={120} autoComplete="off" error={errors.subject} hint="The problem in a few words." required />
          {category?.fields.map((field) => <Question key={field.id} field={field} error={errors[`answer-${field.id}`]} />)}
          <Textarea label="Description" name="description" rows={8} maxLength={5000} error={errors.description} hint="What happened, and what did you expect?" required />
          <Input label="Contact email" name="contactEmail" type="email" defaultValue={me.email} error={errors.contactEmail} hint="News about this ticket goes here, if the site can send email. It always appears in the portal." required />
          <FilePicker files={files} onChange={setFiles} maxFiles={maxFiles} maxFileMb={maxFileMb} />
          <Button type="submit" size="lg">Check and submit</Button>
        </form>
      </Card>
    </div>
  );
}

export function NewTicket({ category = "" }: { category?: string }) {
  return (
    <Loaded query={useSupportHome()}>
      {({ categories, maxFiles, maxFileMb }) => categories.length ? <TicketForm categories={categories} first={categories.some((c) => c.id === category) ? category : ""} maxFiles={maxFiles} maxFileMb={maxFileMb} />
      : <Empty title="Support isn't open at the moment." action={<ButtonLink size="sm" href="/portal/support/tickets">My tickets</ButtonLink>} />}
    </Loaded>
  );
}
