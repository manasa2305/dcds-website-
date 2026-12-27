"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { options, PriorityBadge, words } from "@/components/portal/labels";
import { Facts, Prose } from "@/components/portal/parts";
import { isMock } from "@/lib/api";
import { portalApi } from "@/lib/api/portal";
import { useOpsAnnouncements, useSend } from "@/lib/hooks/portal";
import { useForm } from "@/lib/hooks/useForm";
import { formatDateTime } from "@/lib/utils/format";
import { announcementInput, publishInput } from "@/lib/validations/portal";
import { categories, priorities, visibilities, type OpsAnnouncement } from "@/types/portal";
import { useUser } from "../layout/OpsShell";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card, PageHeader } from "../ui/Card";
import { FormError, Input, SearchInput, Textarea } from "../ui/Input";
import { ConfirmDialog, Modal, ModalActions } from "../ui/Modal";
import { Select } from "../ui/Select";
import { Empty, Loaded } from "../ui/States";
import { Table, type Column } from "../ui/Table";
import { useToast } from "../ui/Toast";
import { LiveOnly } from "./PaymentsPage";

type Events = { id: string; name: string }[];
const audience: Record<OpsAnnouncement["visibility"], string> = {
  PUBLIC: "Everyone, also without a login", EVENT: "Anyone who can see the event", REGISTERED: "Participants registered for the event", INTERNAL: "Organisers only",
};
type State = "DRAFT" | "SCHEDULED" | "PUBLISHED" | "ARCHIVED";
const stateOf = (a: OpsAnnouncement): State => (a.status === "PUBLISHED" && a.publishedAt && Date.parse(a.publishedAt) > Date.now() ? "SCHEDULED" : a.status);
const tones = { DRAFT: "outline", SCHEDULED: "strong", PUBLISHED: "solid", ARCHIVED: "soft" } as const;

const schema = announcementInput.refine((v) => v.eventId || v.visibility === "PUBLIC" || v.visibility === "INTERNAL", { path: ["eventId"], message: "Choose the event this is about." });

function Write({ was, events, admin, onClose, onSaved }: { was?: OpsAnnouncement; events: Events; admin: boolean; onClose: () => void; onSaved: (saved: OpsAnnouncement) => void }) {
  const toast = useToast();
  const save = useSend((input: object) => portalApi.saveAnnouncement(was?.id, input));
  const { errors, failure, pending, formProps } = useForm(schema, async (values) => {
    const saved = await save.mutateAsync(values);
    toast(was ? "Announcement saved" : "Draft saved");
    onSaved(saved);
  });
  return (
    <Modal title={was ? "Edit announcement" : "New announcement"} wide onClose={onClose} busy={pending}>
      <form {...formProps} className="space-y-5">
        {was?.status === "PUBLISHED" && <p className="border-l-2 border-obsidian pl-4">Participants see your changes at once. Nobody is notified a second time.</p>}
        <Input label="Title" name="title" defaultValue={was?.title} error={errors.title} />
        <Textarea label="Announcement" name="content" rows={8} defaultValue={was?.content} error={errors.content} hint="Line breaks are kept, and web addresses become links." />
        <div className="grid gap-5 sm:grid-cols-2">
          <Select label="Event" name="eventId" defaultValue={was?.eventId ?? (admin ? "" : events[0]?.id)} options={[...(admin ? [["", "No single event"] as const] : []), ...events.map((e) => [e.id, e.name] as const)]} error={errors.eventId} />
          <Select label="Who sees it" name="visibility" defaultValue={was?.visibility ?? "REGISTERED"} options={visibilities.filter((v) => admin || v !== "PUBLIC").map((v) => [v, audience[v]] as const)} error={errors.visibility} />
          <Select label="Category" name="category" defaultValue={was?.category ?? "GENERAL"} options={options(categories)} error={errors.category} />
          <Select label="Priority" name="priority" defaultValue={was?.priority ?? "NORMAL"} options={options(priorities)} error={errors.priority} />
        </div>
        <FormError>{failure}</FormError>
        <ModalActions><Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button><Button type="submit" pending={pending && "Saving"}>{was ? "Save changes" : "Save and preview"}</Button></ModalActions>
      </form>
    </Modal>
  );
}

const timeForm = z.object({ publishAt: publishInput.shape.publishAt.unwrap().unwrap() }).refine((v) => Date.parse(v.publishAt) > Date.now(), { path: ["publishAt"], message: "Choose a time in the future." });

function Schedule({ item, onClose, onDone }: { item: OpsAnnouncement; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const send = useSend((at: string) => portalApi.publishAnnouncement(item.id, at));
  const { errors, failure, pending, formProps } = useForm(timeForm, async ({ publishAt }) => {
    await send.mutateAsync(publishAt);
    toast(`Scheduled for ${formatDateTime(publishAt)}`);
    onDone();
  });
  return (
    <Modal title="Publish later" onClose={onClose} busy={pending}>
      <form {...formProps}>
        <Input label="Publish at (Indian time)" name="publishAt" type="datetime-local" error={errors.publishAt} />
        <FormError>{failure}</FormError>
        <ModalActions><Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button><Button type="submit" pending={pending && "Scheduling"}>Schedule</Button></ModalActions>
      </form>
    </Modal>
  );
}

/** Shows an announcement the way participants will read it, with what can be done to it underneath. */
function Preview({ item, mayEdit, onClose, onEdit }: { item: OpsAnnouncement; mayEdit: boolean; onClose: () => void; onEdit: () => void }) {
  const [step, setStep] = useState<"publish" | "later" | "archive">();
  const toast = useToast();
  const publish = useSend(() => portalApi.publishAnnouncement(item.id));
  const archive = useSend(() => portalApi.archiveAnnouncement(item.id));
  const back = () => setStep(undefined);
  const state = stateOf(item);
  if (step === "later") return <Schedule item={item} onClose={back} onDone={onClose} />;
  if (step === "publish") {
    return (
      <ConfirmDialog title="Publish this now?" confirm="Publish" working="Publishing" pending={publish.isPending} error={publish.error} onClose={back} onConfirm={() => publish.mutate(undefined, { onSuccess: () => { toast("Announcement published"); onClose(); } })}>
        <p>{item.visibility === "INTERNAL" ? "Only organisers will see it." : `${audience[item.visibility]} will see it at once.`}</p>
      </ConfirmDialog>
    );
  }
  if (step === "archive") {
    return (
      <ConfirmDialog title="Archive this announcement?" confirm="Archive" working="Archiving" pending={archive.isPending} error={archive.error} onClose={back} onConfirm={() => archive.mutate(undefined, { onSuccess: () => { toast("Announcement archived"); onClose(); } })}>
        <p>Participants no longer see it. You can publish it again later.</p>
      </ConfirmDialog>
    );
  }
  return (
    <Modal title="Preview" side onClose={onClose}>
      <div className="mb-3 flex flex-wrap gap-2"><Badge tone={tones[state]}>{words(state)}</Badge><Badge>{words(item.category)}</Badge><PriorityBadge priority={item.priority} /></div>
      <h3 className="display text-2xl [overflow-wrap:anywhere]">{item.title}</h3>
      <p className="mt-2 text-muted">{item.eventName ?? "All events"}</p>
      <Prose className="mt-5">{item.content}</Prose>
      <div className="mt-8 border-t border-line pt-6">
        <Facts items={[["Who sees it", audience[item.visibility]], item.createdByName !== null && ["Written by", item.createdByName], item.publishedAt !== null && [state === "SCHEDULED" ? "Goes out" : "Published", formatDateTime(item.publishedAt)], ["Last changed", formatDateTime(item.updatedAt)]]} />
      </div>
      {mayEdit && (
        <div className="mt-7 flex flex-wrap gap-3">
          {state !== "PUBLISHED" && <Button onClick={() => setStep("publish")}>Publish now</Button>}
          {state !== "PUBLISHED" && <Button variant="secondary" onClick={() => setStep("later")}>{state === "SCHEDULED" ? "Change the time" : "Publish later"}</Button>}
          <Button variant="secondary" onClick={onEdit}>Edit</Button>
          {state !== "ARCHIVED" && <Button variant="quiet" onClick={() => setStep("archive")}>Archive</Button>}
        </div>
      )}
    </Modal>
  );
}

export function AnnouncementsPage() {
  const admin = useUser().role === "ADMIN";
  const query = useOpsAnnouncements();
  const [search, setSearch] = useState("");
  const [event, setEvent] = useState("");
  const [state, setState] = useState("");
  const [writing, setWriting] = useState<{ was?: OpsAnnouncement }>();
  const [open, setOpen] = useState<OpsAnnouncement>();
  if (isMock) return <LiveOnly title="Announcements" />;
  const writable = query.data?.writable ?? [];
  const mayWrite = admin || writable.length > 0;
  const mayEdit = (a: OpsAnnouncement) => admin || (a.eventId !== null && a.visibility !== "PUBLIC" && writable.some((e) => e.id === a.eventId));
  const events = new Map((query.data?.announcements ?? []).flatMap((a) => (a.eventId && a.eventName ? [[a.eventId, a.eventName] as const] : [])));
  const columns: Column<OpsAnnouncement>[] = [
    { title: "Title", lead: true, sort: (a) => a.title, cell: (a) => <button type="button" onClick={() => setOpen(a)} className="text-left font-semibold [overflow-wrap:anywhere] hover:underline">{a.title}</button> },
    { title: "Event", sort: (a) => a.eventName ?? "", cell: (a) => a.eventName ?? "All events" },
    { title: "Who sees it", spare: true, cell: (a) => audience[a.visibility] },
    { title: "Priority", spare: true, sort: (a) => priorities.indexOf(a.priority), cell: (a) => words(a.priority) },
    { title: "Status", sort: stateOf, cell: (a) => <Badge tone={tones[stateOf(a)]}>{words(stateOf(a))}</Badge> },
    { title: "Date", sort: (a) => a.publishedAt ?? a.updatedAt, cell: (a) => formatDateTime(a.publishedAt ?? a.updatedAt) },
    { title: "Actions", cell: (a) => <div className="flex justify-end"><Button size="sm" variant="secondary" onClick={() => setOpen(a)}>Open<span className="sr-only"> {a.title}</span></Button></div> },
  ];
  return (
    <>
      <PageHeader title="Announcements" lead={mayWrite ? "Write once. Participants read it in the portal, and organisers here." : "From the admins and the other organisers of your events."}>
        {mayWrite && <Button onClick={() => setWriting({})}><Plus size={18} aria-hidden />New announcement</Button>}
      </PageHeader>
      <Card flush>
        <div className="flex flex-wrap items-end gap-4 px-6 pt-2 pb-5">
          <SearchInput label="Search announcements" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full sm:w-64" />
          <Select label="Event" value={event} onChange={(e) => setEvent(e.target.value)} options={[["", "All events"], ...events]} className="min-w-40 max-sm:flex-1" />
          <Select label="Status" value={state} onChange={(e) => setState(e.target.value)} options={[["", "All"], ...options(["DRAFT", "SCHEDULED", "PUBLISHED", "ARCHIVED"] as const)]} className="min-w-36 max-sm:flex-1" />
        </div>
        <Loaded query={query}>
          {({ announcements }) => (
            <Table caption="Announcements" columns={columns} rowKey={(a) => a.id} empty={<Empty title={announcements.length ? "No announcements match." : "Nothing has been written yet."} />}
              rows={announcements.filter((a) => (!event || a.eventId === event) && (!state || stateOf(a) === state) && `${a.title} ${a.content}`.toLowerCase().includes(search.trim().toLowerCase()))} />
          )}
        </Loaded>
      </Card>
      {open && <Preview item={open} mayEdit={mayEdit(open)} onClose={() => setOpen(undefined)} onEdit={() => { setWriting({ was: open }); setOpen(undefined); }} />}
      {writing && <Write was={writing.was} events={writable} admin={admin} onClose={() => setWriting(undefined)} onSaved={(saved) => { setWriting(undefined); setOpen(saved); }} />}
    </>
  );
}
