"use client";

import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import type { z } from "zod";
import { options, words } from "@/components/portal/labels";
import { portalApi } from "@/lib/api/portal";
import { useContent, useSend } from "@/lib/hooks/portal";
import { useForm } from "@/lib/hooks/useForm";
import { formatDateTime, toField } from "@/lib/utils/format";
import { contentCreate } from "@/lib/validations/portal";
import { milestoneStates, milestoneTypes, resourceTypes, resourceVisibilities, sessionCategories, type ContentItem, type ContentKind } from "@/types/portal";
import { Badge } from "../ui/Badge";
import { Button, IconButton } from "../ui/Button";
import { Card } from "../ui/Card";
import { FormError, Input, Textarea } from "../ui/Input";
import { ConfirmDialog, Modal, ModalActions } from "../ui/Modal";
import { Select } from "../ui/Select";
import { Empty, Loaded } from "../ui/States";
import { useToast } from "../ui/Toast";

/** One item of any kind. Which fields it has depends on the kind. */
type Item = { id: string; title: string; isPublished: boolean } & Partial<ContentItem<"milestones"> & ContentItem<"schedule"> & ContentItem<"resources"> & ContentItem<"rules">>;

const kinds: Record<ContentKind, { title: string; one: string; note: string; none: string }> = {
  milestones: { title: "Timeline", one: "milestone", note: "The steps participants follow. Progress is counted from these.", none: "Add the dates participants should know, such as the briefing and the start." },
  schedule: { title: "Schedule", one: "session", note: "What happens when, on the day or days of the event. Anyone can see it on the event's page. Important notes are only for registered participants.", none: "Add what happens, hour by hour." },
  rules: { title: "Rules and guidelines", one: "rule", note: "Each change to a rule's text gives it a new version number.", none: "Add the rules participants must know." },
  resources: { title: "Resources", one: "resource", note: "Links to the CTF platform, the community, handbooks and so on.", none: "Add the links participants need." },
};
const seen: Record<(typeof resourceVisibilities)[number], string> = { PUBLIC: "Anyone who can see the event", REGISTERED: "Registered participants", CONFIRMED: "Confirmed participants" };
const stateWords: Record<(typeof milestoneStates)[number], string> = { AUTO: "Follow the dates", UPCOMING: "Upcoming", CURRENT: "Happening now", COMPLETED: "Completed" };

function ItemForm({ eventId, kind, was, onClose }: { eventId: string; kind: ContentKind; was?: Item; onClose: () => void }) {
  const toast = useToast();
  const send = useSend((input: object) => portalApi.saveContent(eventId, kind, was?.id, input));
  // An unticked box is missing from the form, and "missing" would mean "leave as it is" to the server.
  const { errors, failure, pending, formProps } = useForm(contentCreate[kind] as z.ZodType<object>, async (values) => {
    await send.mutateAsync(values);
    toast(`Saved ${kinds[kind].one}`);
    onClose();
  });
  const timed = kind === "milestones" || kind === "schedule";
  return (
    <Modal title={`${was ? "Edit" : "New"} ${kinds[kind].one}`} wide onClose={onClose} busy={pending}>
      <form {...formProps} className="space-y-5">
        <Input label="Title" name="title" defaultValue={was?.title} error={errors.title} />
        {kind === "rules" && <Textarea label="Text" name="content" rows={10} defaultValue={was?.content} error={errors.content} />}
        {timed && (
          <div className="grid gap-5 sm:grid-cols-2">
            <Input label="Starts" name="startAt" type="datetime-local" defaultValue={toField(was?.startAt ?? null)} error={errors.startAt} />
            <Input label="Ends (optional)" name="endAt" type="datetime-local" defaultValue={toField(was?.endAt ?? null)} error={errors.endAt} />
            {kind === "milestones" && <Select label="Kind" name="milestoneType" defaultValue={was?.milestoneType ?? "OTHER"} options={options(milestoneTypes)} error={errors.milestoneType} />}
            {kind === "milestones" && <Select label="Status" name="status" defaultValue={was?.status ?? "AUTO"} options={milestoneStates.map((s) => [s, stateWords[s]] as const)} hint="Set it yourself if the day doesn't go to plan." error={errors.status} />}
            {kind === "schedule" && <Select label="Kind" name="category" defaultValue={was?.category ?? "SESSION"} options={options(sessionCategories)} error={errors.category} />}
            {kind === "schedule" && <Input label="Venue (optional)" name="venue" defaultValue={was?.venue ?? ""} error={errors.venue} />}
          </div>
        )}
        {kind === "resources" && (
          <>
            <Input label="Address" name="resourceUrl" type="url" defaultValue={was?.resourceUrl} error={errors.resourceUrl} hint="Starts with https://" />
            <div className="grid gap-5 sm:grid-cols-2">
              <Select label="Kind" name="resourceType" defaultValue={was?.resourceType ?? "LINK"} options={options(resourceTypes)} error={errors.resourceType} />
              <Select label="Who sees it" name="visibility" defaultValue={was?.visibility ?? "REGISTERED"} options={resourceVisibilities.map((v) => [v, seen[v]] as const)} error={errors.visibility} />
            </div>
          </>
        )}
        {kind !== "rules" && <Textarea label="Description (optional)" name="description" rows={3} defaultValue={was?.description ?? ""} error={errors.description} />}
        {kind === "schedule" && <Input label="Important note (optional)" name="notes" defaultValue={was?.notes ?? ""} error={errors.notes} />}
        <label className="flex min-h-11 items-center gap-3"><input type="checkbox" name="isPublished" defaultChecked={was?.isPublished} className="size-5 accent-obsidian" />Published, so participants see it</label>
        <FormError>{failure}</FormError>
        <ModalActions><Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button><Button type="submit" pending={pending && "Saving"}>Save</Button></ModalActions>
      </form>
    </Modal>
  );
}

const about = (kind: ContentKind, item: Item) =>
  kind === "rules" ? `Version ${item.version}`
  : kind === "resources" ? [words(item.resourceType ?? ""), item.visibility && seen[item.visibility], item.resourceUrl].filter(Boolean).join(" · ")
  : [item.startAt && formatDateTime(item.startAt), kind === "milestones" ? item.status !== "AUTO" && item.status && `Set to ${stateWords[item.status].toLowerCase()}` : item.venue].filter(Boolean).join(" · ");

export function ContentCard({ eventId, kind }: { eventId: string; kind: ContentKind }) {
  const query = useContent(eventId, kind);
  const toast = useToast();
  const [open, setOpen] = useState<{ was?: Item }>();
  const [removing, setRemoving] = useState<Item>();
  const remove = useSend((id: string) => portalApi.deleteContent(eventId, kind, id));
  const publish = useSend((item: Item) => portalApi.saveContent(eventId, kind, item.id, { isPublished: !item.isPublished }));
  const reorder = useSend((ids: string[]) => portalApi.reorderContent(eventId, kind, ids));
  const { title, one, note, none } = kinds[kind];
  const items = (query.data ?? []) as Item[];
  const move = (i: number, by: number) => {
    const ids = items.map((item) => item.id);
    [ids[i], ids[i + by]] = [ids[i + by], ids[i]];
    reorder.mutate(ids, { onError: () => toast("Couldn't change the order. Try again") });
  };
  // Things with a time are shown in order of time, so only two that start together can change places.
  const mayMove = (i: number, by: number) => {
    const other = items[i + by];
    return Boolean(other) && !reorder.isPending && ((kind !== "milestones" && kind !== "schedule") || other.startAt === items[i].startAt);
  };
  return (
    <Card title={title} note={note} flush action={<Button size="sm" onClick={() => setOpen({})}><Plus size={16} aria-hidden />Add {one}</Button>}>
      <Loaded query={query} rows={3}>
        {() => items.length ? (
          <ul>
            {items.map((item, i) => (
              <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-3 pr-3 pl-6 last:border-0">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="font-semibold">{item.title}</span>{!item.isPublished && <Badge>Draft</Badge>}</p>
                  <p className="text-sm [overflow-wrap:anywhere] text-muted">{about(kind, item)}</p>
                </div>
                <div className="flex items-center">
                  {(mayMove(i, -1) || mayMove(i, 1)) && (
                    <>
                      <IconButton label={`Move ${item.title} up`} disabled={!mayMove(i, -1)} onClick={() => move(i, -1)} className="disabled:opacity-30"><ArrowUp size={17} /></IconButton>
                      <IconButton label={`Move ${item.title} down`} disabled={!mayMove(i, 1)} onClick={() => move(i, 1)} className="disabled:opacity-30"><ArrowDown size={17} /></IconButton>
                    </>
                  )}
                  <IconButton label={`Edit ${item.title}`} onClick={() => setOpen({ was: item })}><Pencil size={17} /></IconButton>
                  <IconButton label={`Delete ${item.title}`} onClick={() => { remove.reset(); setRemoving(item); }}><Trash2 size={17} /></IconButton>
                  <Button size="sm" variant="secondary" className="ml-2" disabled={publish.isPending} onClick={() => publish.mutate(item, { onSuccess: () => toast(item.isPublished ? "Hidden from participants" : "Published"), onError: () => toast("Couldn't save that. Try again") })}>{item.isPublished ? "Hide" : "Publish"}<span className="sr-only"> {item.title}</span></Button>
                </div>
              </li>
            ))}
          </ul>
        ) : <Empty title="Nothing here yet.">{none}</Empty>}
      </Loaded>
      {open && <ItemForm eventId={eventId} kind={kind} was={open.was} onClose={() => setOpen(undefined)} />}
      {removing && (
        <ConfirmDialog title={`Delete this ${one}?`} confirm="Delete" working="Deleting" pending={remove.isPending} error={remove.error} onClose={() => setRemoving(undefined)} onConfirm={() => remove.mutate(removing.id, { onSuccess: () => { toast(`Deleted ${one}`); setRemoving(undefined); } })}>
          <p><strong className="font-semibold">{removing.title}</strong> is removed for everyone. To take it away for a while, hide it instead.</p>
        </ConfirmDialog>
      )}
    </Card>
  );
}
