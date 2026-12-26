"use client";

import { Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { z } from "zod";
import { portalApi } from "@/lib/api/portal";
import { usePortalEvent, useRegistration, useSend } from "@/lib/hooks/portal";
import { useForm } from "@/lib/hooks/useForm";
import { formatMoney } from "@/lib/utils/format";
import { registrationInput } from "@/lib/validations/portal";
import type { PortalEvent, RegistrationField } from "@/types/portal";
import { Button, ButtonLink, IconButton } from "../ops/ui/Button";
import { Card, PageHeader } from "../ops/ui/Card";
import { Field, FormError, Input, Textarea } from "../ops/ui/Input";
import { Select } from "../ops/ui/Select";
import { Empty, Loaded } from "../ops/ui/States";
import { useToast } from "../ops/ui/Toast";
import { eventDates } from "./parts";
import { registrationWords } from "./labels";
import { PersonalFields } from "./Auth";
import { teamWords } from "./Events";
import { useProfile } from "./PortalShell";

/** Turns the flat form into what the API takes, and checks the event's own questions. The server checks it all again. */
function formFor(event: PortalEvent) {
  return z.preprocess((raw) => {
    const flat = raw as Record<string, string>;
    const people = Object.keys(flat).filter((key) => key.startsWith("member-name-")).map((key) => ({ name: flat[key], email: flat[key.replace("name", "email")] }));
    const answers = Object.fromEntries(event.registrationFields.map(({ key, type }) => [key, type === "CHECKBOX" ? (flat[`answer-${key}`] ? "true" : "") : (flat[`answer-${key}`] ?? "")]));
    return { ...flat, teamMembers: people, answers };
  }, registrationInput).superRefine((value, check) => {
    const problem = (path: string, message: string) => check.addIssue({ code: "custom", path: [path], message });
    if (event.requireStudentNumber && !value.studentNumber) problem("studentNumber", "Enter your student number.");
    if (event.teamMax > 1) {
      const size = value.teamMembers.length + 1;
      if (size < event.teamMin) problem("teamMembers", `A team has at least ${event.teamMin} people, including you.`);
      if (size > 1 && !value.teamName) problem("teamName", "Enter a team name.");
    }
    for (const { key, type, required } of event.registrationFields) {
      const answer = value.answers[key]?.trim();
      if (!answer) {
        if (required) problem(`answer-${key}`, type === "CHECKBOX" ? "Tick this to continue." : "Answer this question.");
      } else if (type === "NUMBER" && !/^-?\d{1,12}(\.\d{1,6})?$/.test(answer)) problem(`answer-${key}`, "Enter a number.");
      else if (type === "URL" && !/^https?:\/\//i.test(answer)) problem(`answer-${key}`, "Enter an address that starts with https://.");
      else if (type !== "LONG_TEXT" && answer.length > 300) problem(`answer-${key}`, "Keep this under 300 characters.");
    }
  });
}

function Question({ field, error }: { field: RegistrationField; error?: string }) {
  const name = `answer-${field.key}`;
  const label = field.required || field.type === "CHECKBOX" ? field.label : `${field.label} (optional)`;
  const common = { label, name, error, hint: field.help || undefined };
  if (field.type === "SELECT") return <Select {...common} defaultValue="" options={[["", "Choose one"], ...field.options.map((o) => [o, o] as const)]} />;
  if (field.type === "LONG_TEXT") return <Textarea {...common} rows={4} className="sm:col-span-2" />;
  if (field.type === "CHECKBOX") {
    return (
      <Field label="Please confirm" error={error} hint={common.hint} className="sm:col-span-2">
        {(control) => <label htmlFor={control.id} className="flex min-h-11 items-center gap-3"><input type="checkbox" name={name} {...control} className="size-5 shrink-0 accent-obsidian" />{field.label}</label>}
      </Field>
    );
  }
  return <Input {...common} inputMode={field.type === "NUMBER" ? "decimal" : field.type === "URL" ? "url" : undefined} />;
}

function RegisterForm({ event }: { event: PortalEvent }) {
  const me = useProfile();
  const router = useRouter();
  const toast = useToast();
  const send = useSend((input: object) => portalApi.register(event.id, input));
  const team = event.teamMax > 1;
  const [members, setMembers] = useState(() => Array.from({ length: Math.max(0, event.teamMin - 1) }, (_, i) => i));
  const schema = useMemo(() => formFor(event), [event]);
  const { errors, failure, pending, formProps } = useForm(schema, async (values) => {
    const mine = await send.mutateAsync(values);
    toast(mine.registrationStatus === "CONFIRMED" ? `You're in. Your number is ${mine.registrationNumber}` : `Registered as ${mine.registrationNumber}`);
    router.replace(mine.paymentStatus === "NOT_REQUIRED" ? `/portal/my-events/${event.id}` : `/portal/events/${event.id}/payment`);
  });
  const grid = "grid gap-5 sm:grid-cols-2";
  return (
    <form {...formProps} className="max-w-3xl space-y-4">
      <Card title="About you" note="Filled in from your profile. What you change here is kept with this registration.">
        <div className={grid}>
          <Input label="Full name" name="name" autoComplete="name" defaultValue={me.name} error={errors.name} />
          <Input label="Email" value={me.email} readOnly hint="Your account's address. Messages go here." />
          <PersonalFields values={me} errors={errors} studentNumberRequired={event.requireStudentNumber} />
        </div>
      </Card>
      {team && (
        <Card title="Your team" note={`${teamWords(event)}, counting you.`}>
          <Input label={event.teamMin > 1 ? "Team name" : "Team name (if you have a team)"} name="teamName" autoComplete="off" error={errors.teamName} className="sm:max-w-sm" />
          <ul className="mt-5 space-y-5">
            {members.map((id, i) => (
              <li key={id} className="grid items-end gap-3 border-t border-line pt-5 sm:grid-cols-[1fr_1fr_auto]">
                <Input label={`Member ${i + 2}`} name={`member-name-${id}`} autoComplete="off" />
                <Input label="Email (optional)" name={`member-email-${id}`} type="email" autoComplete="off" />
                <IconButton label={`Remove member ${i + 2}`} disabled={members.length + 1 <= event.teamMin} onClick={() => setMembers(members.filter((other) => other !== id))} className="disabled:opacity-30"><X size={18} /></IconButton>
              </li>
            ))}
          </ul>
          <FormError>{errors.teamMembers}</FormError>
          {members.length + 1 < event.teamMax && <Button variant="secondary" size="sm" className="mt-5" onClick={() => setMembers([...members, Math.max(-1, ...members) + 1])}><Plus size={16} aria-hidden />Add a member</Button>}
        </Card>
      )}
      {event.registrationFields.length > 0 && <Card title="A few questions"><div className={grid}>{event.registrationFields.map((field) => <Question key={field.key} field={field} error={errors[`answer-${field.key}`]} />)}</div></Card>}
      <Card>
        <p>{event.registrationFee ? <>The fee is <strong className="font-semibold">{formatMoney(event.registrationFee)}</strong>. Next, you pay and send the receipt. Your place is confirmed once the organisers have checked it.</> : "There is no fee. Your place is confirmed as soon as you register."}</p>
        <FormError>{failure}</FormError>
        <div className="mt-6 flex flex-wrap gap-3">
          <Button type="submit" size="lg" pending={pending && "Registering"}>{event.registrationFee ? "Register and continue to payment" : "Register"}</Button>
          <ButtonLink href={`/portal/events/${event.id}`} variant="quiet" size="lg">Cancel</ButtonLink>
        </div>
      </Card>
    </form>
  );
}

export function RegisterScreen({ eventId }: { eventId: string }) {
  const query = usePortalEvent(eventId);
  const mine = useRegistration(eventId);
  // Whether registering is possible is decided when the page opens. Otherwise the form would vanish while it is being filled in.
  const [allowed, setAllowed] = useState<boolean>();
  if (allowed === undefined && query.data && mine.data !== undefined) setAllowed(query.data.registrationState === "OPEN" && !mine.data);
  return (
    <Loaded query={query}>
      {(event) => (
        <>
          <PageHeader title={`Register for ${event.name}`} lead={`${eventDates(event)}, ${event.venue}`} />
          <Loaded query={mine}>
            {(registration) =>
              allowed ? <RegisterForm event={event} />
              : <Card>{registration ? <Empty title={registration.registrationStatus === "CANCELLED" ? "Your registration was cancelled." : `You're already registered as ${registration.registrationNumber}.`} action={<ButtonLink href={`/portal/my-events/${event.id}`} size="sm">Open my registration</ButtonLink>} />
                : <Empty title={`${registrationWords[event.registrationState]}.`} action={<ButtonLink href="/portal/events" size="sm" variant="secondary">See other events</ButtonLink>} />}</Card>}
          </Loaded>
        </>
      )}
    </Loaded>
  );
}
