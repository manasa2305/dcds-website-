"use client";

import { Plus, Upload, X } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { z } from "zod";
import { Cover } from "@/components/portal/Events";
import { eventStatusLabel } from "@/components/portal/labels";
import { isMock } from "@/lib/api";
import { messageOf } from "@/lib/api/errors";
import { portalApi, uploadPoster } from "@/lib/api/portal";
import { usePortalSettings, useSend } from "@/lib/hooks/portal";
import { useEvent } from "@/lib/hooks/queries";
import { useForm } from "@/lib/hooks/useForm";
import { can } from "@/lib/permissions";
import { toField } from "@/lib/utils/format";
import { shrinkImage } from "@/lib/utils/shrink-image";
import { settingsUpdate } from "@/lib/validations/portal";
import { eventStatuses, fieldTypes, type PortalSettings, type RegistrationField } from "@/types/portal";
import { useUser } from "../layout/OpsShell";
import { Button, ButtonLink, IconButton } from "../ui/Button";
import { Card, PageHeader } from "../ui/Card";
import { FormError, Input, Textarea } from "../ui/Input";
import { Select } from "../ui/Select";
import { Loaded } from "../ui/States";
import { useToast } from "../ui/Toast";
import { ContentCard } from "./EventContent";
import { LiveOnly } from "./PaymentsPage";

const numbers = ["registrationFee", "teamMin", "teamMax"];
/** A form gives text. This turns it into numbers and ticks, and leaves the checking to the shared schema. */
const fromForm = (boxes: string[], more?: () => object) =>
  z.preprocess((raw) => {
    const values: Record<string, unknown> = { ...(raw as object), ...more?.() };
    for (const key of numbers) if (key in values) values[key] = String(values[key]).trim() ? Number(values[key]) : NaN;
    for (const key of boxes) values[key] = values[key] === "on";
    return values;
  }, settingsUpdate);

/** Each part is saved by itself, so a mistake in one doesn't hold up the others. */
function Part({ eventId, title, note, boxes = [], more, children }: { eventId: string; title: string; note?: string; boxes?: string[]; more?: () => object; children: (errors: Record<string, string>) => ReactNode }) {
  const toast = useToast();
  const save = useSend((input: object) => portalApi.saveSettings(eventId, input));
  const { errors, failure, pending, formProps } = useForm(fromForm(boxes, more), async (values) => {
    await save.mutateAsync(values);
    toast(`${title} saved`);
  });
  return (
    <Card title={title} note={note}>
      <form {...formProps}>
        {children(errors)}
        <FormError>{failure}</FormError>
        <Button type="submit" className="mt-6" pending={pending && "Saving"}>Save</Button>
      </form>
    </Card>
  );
}
const Tick = ({ name, checked, children }: { name: string; checked: boolean; children: ReactNode }) => (
  <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name={name} defaultChecked={checked} className="size-5 shrink-0 accent-obsidian" />{children}</label>
);
const grid = "grid gap-5 sm:grid-cols-2";

let count = 0;
const next = () => `new-${++count}`;

type Draft = Omit<RegistrationField, "options"> & { id: string; options: string };
/** Answers are stored under a key, so an existing question keeps the one it has. */
function keyFor(label: string, taken: Set<string>) {
  const base = label.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^[^a-z]+|_+$/g, "").slice(0, 34).replace(/_+$/, "") || "question";
  let key = base;
  for (let n = 2; taken.has(key); n++) key = `${base}_${n}`;
  taken.add(key);
  return key;
}

function Questions({ eventId, fields }: { eventId: string; fields: RegistrationField[] }) {
  const [list, setList] = useState<Draft[]>(() => fields.map((f) => ({ ...f, id: f.key, options: f.options.join("\n") })));
  const edit = (id: string, change: Partial<Draft>) => setList(list.map((f) => (f.id === id ? { ...f, ...change } : f)));
  const collect = () => {
    const taken = new Set(list.map((f) => f.key).filter(Boolean));
    return { registrationFields: list.map(({ options, ...f }) => ({ key: f.key || keyFor(f.label, taken), label: f.label, type: f.type, required: f.required, help: f.help, options: f.type === "SELECT" ? options.split("\n").map((o) => o.trim()).filter(Boolean) : [] })) };
  };
  return (
    <Part eventId={eventId} title="Questions when registering" note="Everyone is asked for their name, contact, college, department and year. Add what this event needs besides." more={collect}>
      {(errors) => (
        <>
          <ul className="space-y-4">
            {list.map((f, i) => (
              <li key={f.id} className="rounded-card border border-line p-5">
                <div className="flex items-start gap-3">
                  <Input label={`Question ${i + 1}`} value={f.label} onChange={(e) => edit(f.id, { label: e.target.value })} className="flex-1" />
                  <IconButton label={`Remove question ${i + 1}`} onClick={() => setList(list.filter((other) => other.id !== f.id))}><X size={18} /></IconButton>
                </div>
                <div className={`mt-4 ${grid}`}>
                  <Select label="Answer" value={f.type} onChange={(e) => edit(f.id, { type: e.target.value as Draft["type"] })} options={fieldTypes.map((t) => [t, ({ TEXT: "Short text", LONG_TEXT: "Long text", NUMBER: "Number", URL: "Web address", SELECT: "One of a list", CHECKBOX: "Tick box" } as const)[t]] as const)} />
                  <Input label="Help text (optional)" value={f.help} onChange={(e) => edit(f.id, { help: e.target.value })} />
                  {f.type === "SELECT" && <Textarea label="Choices, one on each line" value={f.options} onChange={(e) => edit(f.id, { options: e.target.value })} rows={4} className="sm:col-span-2" />}
                </div>
                <label className="mt-3 flex min-h-11 items-center gap-3"><input type="checkbox" checked={f.required} onChange={(e) => edit(f.id, { required: e.target.checked })} className="size-5 accent-obsidian" />{f.type === "CHECKBOX" ? "Must be ticked" : "Must be answered"}</label>
              </li>
            ))}
          </ul>
          <Button variant="secondary" size="sm" className={list.length ? "mt-4" : undefined} onClick={() => setList([...list, { id: next(), key: "", label: "", type: "TEXT", required: false, options: "", help: "" }])}><Plus size={16} aria-hidden />Add a question</Button>
          <FormError>{errors.registrationFields}</FormError>
        </>
      )}
    </Part>
  );
}

/** Saved as soon as a picture is chosen, like any other upload. */
function Poster({ eventId, url }: { eventId: string; url: string | null }) {
  const toast = useToast();
  const [problem, setProblem] = useState<string>();
  const picker = useRef<HTMLInputElement>(null);
  const upload = useSend(async (file: File) => uploadPoster(eventId, await shrinkImage(file)));
  const change = useSend((bannerUrl: string) => portalApi.saveSettings(eventId, { bannerUrl }));
  const busy = upload.isPending || change.isPending;
  const attempt = async (work: () => Promise<unknown>, done: string) => {
    setProblem(undefined);
    try {
      await work();
      toast(done);
    } catch (error) {
      setProblem(messageOf(error));
    }
  };
  const uploaded = url?.startsWith("/");
  return (
    <Card title="Poster" note="Participants see it on the event's card and page, in place of the black pattern. Anyone with the event's address can see it.">
      <Cover event={{ bannerUrl: url }} className="aspect-[5/2] w-full max-w-xl rounded-card" />
      <p className="mt-3 text-sm text-muted">This is how the card cuts it. The event&apos;s own page and the list cut it to a square, so a wide picture with its words close to the middle works best, about 1500 by 600.</p>
      <input ref={picker} type="file" aria-label="Poster file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => {
        const file = e.target.files?.[0];
        // Emptied, so the same file can be chosen again.
        e.target.value = "";
        if (file) void attempt(() => upload.mutateAsync(file), "Poster saved");
      }} />
      <div className="mt-5 flex flex-wrap gap-2">
        <Button disabled={busy} pending={upload.isPending && "Uploading"} onClick={() => picker.current?.click()}><Upload size={18} aria-hidden />{url ? "Replace poster" : "Upload poster"}</Button>
        {url && <Button variant="secondary" disabled={busy} pending={change.isPending && "Removing"} onClick={() => void attempt(() => change.mutateAsync(""), "Poster removed")}>Remove poster</Button>}
      </div>
      <FormError>{problem}</FormError>
      {!uploaded && (
        <form key={url} className="mt-6 flex flex-wrap items-end gap-3" onSubmit={(e) => {
          e.preventDefault();
          const address = String(new FormData(e.currentTarget).get("bannerUrl")).trim();
          void attempt(() => change.mutateAsync(address), address ? "Poster saved" : "Poster removed");
        }}>
          <div className="min-w-0 flex-1 basis-64"><Input label="Or the address of a picture" name="bannerUrl" type="url" defaultValue={url ?? ""} placeholder="https://" /></div>
          <Button type="submit" variant="secondary" disabled={busy}>Use this address</Button>
        </form>
      )}
    </Card>
  );
}

function About({ eventId, s }: { eventId: string; s: PortalSettings }) {
  const [links, setLinks] = useState(() => s.links.map((link) => ({ ...link, id: next() })));
  const edit = (id: string, change: object) => setLinks(links.map((l) => (l.id === id ? { ...l, ...change } : l)));
  return (
    <Part eventId={eventId} title="About the event" note="Leave out what doesn't apply. The name, description, dates and venue come from the event itself." more={() => ({ links: links.filter((l) => l.label.trim() || l.url.trim()).map(({ label, url }) => ({ label, url })) })}>
      {(errors) => (
        <div className="space-y-5">
          <Textarea label="Objectives" name="objectives" rows={3} defaultValue={s.objectives ?? ""} error={errors.objectives} />
          <Textarea label="Format" name="eventFormat" rows={3} defaultValue={s.eventFormat ?? ""} error={errors.eventFormat} />
          <Textarea label="Who can take part" name="eligibility" rows={3} defaultValue={s.eligibility ?? ""} error={errors.eligibility} />
          <Textarea label="Organising team" name="organisingTeam" rows={2} defaultValue={s.organisingTeam ?? ""} error={errors.organisingTeam} />
          <fieldset>
            <legend className="font-medium">Links</legend>
            {links.map((link, i) => (
              <div key={link.id} className="mt-3 grid items-end gap-3 sm:grid-cols-[1fr_1.6fr_auto]">
                <Input label={`Name of link ${i + 1}`} value={link.label} onChange={(e) => edit(link.id, { label: e.target.value })} />
                <Input label="Address" type="url" value={link.url} onChange={(e) => edit(link.id, { url: e.target.value })} />
                <IconButton label={`Remove link ${i + 1}`} onClick={() => setLinks(links.filter((l) => l.id !== link.id))}><X size={18} /></IconButton>
              </div>
            ))}
            <Button variant="secondary" size="sm" className="mt-3" onClick={() => setLinks([...links, { id: next(), label: "", url: "" }])}><Plus size={16} aria-hidden />Add a link</Button>
            <FormError>{errors.links}</FormError>
          </fieldset>
        </div>
      )}
    </Part>
  );
}

function Settings({ eventId, settings: s }: { eventId: string; settings: PortalSettings }) {
  return (
    <>
      <Part eventId={eventId} title="Visibility and status" boxes={["isPublished"]}>
        {(errors) => (
          <div className="space-y-4">
            <Tick name="isPublished" checked={s.isPublished}>Show this event in the participant portal</Tick>
            <Select label="Status participants see" name="portalStatus" defaultValue={s.portalStatus} options={[["AUTO", "Automatic, by the dates"], ...eventStatuses.map((v) => [v, eventStatusLabel(v)] as const)]} error={errors.portalStatus} hint="Automatic follows the registration dates below, then the event's own start and end. If you choose another, registered participants are notified. A completed or cancelled event always shows as that." className="sm:max-w-sm" />
          </div>
        )}
      </Part>
      <Part eventId={eventId} title="Registration" note="People register on VIT's site. These details are shown on the event's page." boxes={["requireStudentNumber"]}>
        {(errors) => (
          <div className={grid}>
            <Input label="Opens (optional)" name="registrationOpensAt" type="datetime-local" defaultValue={toField(s.registrationOpensAt)} error={errors.registrationOpensAt} />
            <Input label="Closes (optional)" name="registrationClosesAt" type="datetime-local" defaultValue={toField(s.registrationClosesAt)} error={errors.registrationClosesAt} />
            <Input label="Smallest team" name="teamMin" type="number" min={1} max={20} defaultValue={s.teamMin} error={errors.teamMin} />
            <Input label="Largest team" name="teamMax" type="number" min={1} max={20} defaultValue={s.teamMax} error={errors.teamMax} hint="1 and 1 for individuals. One person registers the whole team." />
            <div className="sm:col-span-2"><Tick name="requireStudentNumber" checked={s.requireStudentNumber}>Ask for the student registration number</Tick></div>
          </div>
        )}
      </Part>
      <Part eventId={eventId} title="Payment" note="With a fee, imported participants send a receipt to get their pass. A new fee applies to everyone who hasn't sent one.">
        {(errors) => (
          <div className="space-y-5">
            <div className={grid}>
              <Input label="Fee in rupees" name="registrationFee" type="number" min={0} step="0.01" defaultValue={s.registrationFee} error={errors.registrationFee} hint="0 for a free event" />
              <Input label="Pay by (optional)" name="paymentDeadline" type="datetime-local" defaultValue={toField(s.paymentDeadline)} error={errors.paymentDeadline} />
              <Input label="Method" name="paymentMethod" defaultValue={s.paymentMethod ?? ""} error={errors.paymentMethod} hint="For example UPI or bank transfer" />
              <Input label="UPI ID" name="paymentUpiId" autoComplete="off" defaultValue={s.paymentUpiId ?? ""} error={errors.paymentUpiId} hint="Check it twice. Participants pay to this." />
            </div>
            <Textarea label="Instructions" name="paymentInstructions" rows={4} defaultValue={s.paymentInstructions ?? ""} error={errors.paymentInstructions} />
          </div>
        )}
      </Part>
      <Questions eventId={eventId} fields={s.registrationFields} />
      <Poster eventId={eventId} url={s.bannerUrl} />
      <About eventId={eventId} s={s} />
    </>
  );
}

const tabs = ["Settings", "Timeline", "Schedule", "Rules", "Resources"] as const;
const kindOf = { Timeline: "milestones", Schedule: "schedule", Rules: "rules", Resources: "resources" } as const;

export function EventPortalPage({ eventId }: { eventId: string }) {
  const admin = can(useUser(), "portal:manage");
  const event = useEvent(eventId);
  const settings = usePortalSettings(eventId);
  const [tab, setTab] = useState<(typeof tabs)[number]>("Settings");
  if (!admin) return <PageHeader title="This page is for admins" />;
  if (isMock) return <LiveOnly title="Participant portal" />;
  return (
    <>
      <PageHeader title="Participant portal" lead={event.data?.name}><ButtonLink variant="secondary" href={`/ops/events/${encodeURIComponent(eventId)}`}>Back to the event</ButtonLink></PageHeader>
      <div role="group" aria-label="Part" className="mb-4 flex flex-wrap gap-1.5">
        {tabs.map((name) => <button key={name} type="button" aria-pressed={tab === name} onClick={() => setTab(name)} className="min-h-10 rounded-full bg-white px-4 text-sm transition-colors hover:bg-wash aria-pressed:bg-obsidian aria-pressed:font-medium aria-pressed:text-white">{name}</button>)}
      </div>
      <div className="max-w-4xl space-y-4">
        {/* Hidden rather than taken away, so what was typed in the settings isn't lost when looking at another part. */}
        <div hidden={tab !== "Settings"} className="space-y-4"><Loaded query={settings}>{(s) => <Settings eventId={eventId} settings={s} />}</Loaded></div>
        {tab !== "Settings" && <ContentCard key={tab} eventId={eventId} kind={kindOf[tab]} />}
      </div>
    </>
  );
}
