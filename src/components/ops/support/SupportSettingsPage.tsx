"use client";

import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { options, words } from "@/components/portal/labels";
import { isMock, messageOf } from "@/lib/api";
import { supportApi } from "@/lib/api/support";
import { useSend } from "@/lib/hooks/portal";
import { useSupportAgents, useSupportCategories, useSupportEmails, useSupportMetrics, useSupportSettings } from "@/lib/hooks/support";
import { formatDateTime, plural } from "@/lib/utils/format";
import { categoryInput, supportSettingsInput } from "@/lib/validations/support";
import { supportFieldTypes, type SupportAgent, type SupportCategory, type SupportField, type SupportSettings } from "@/types/support";
import { StatStrip } from "../dashboard/StatCard";
import { LiveOnly } from "../portal/PaymentsPage";
import { Badge } from "../ui/Badge";
import { Button, IconButton } from "../ui/Button";
import { Card, PageHeader } from "../ui/Card";
import { FormError, Input } from "../ui/Input";
import { Modal, ModalActions } from "../ui/Modal";
import { Select } from "../ui/Select";
import { Empty, Loaded } from "../ui/States";
import { Table } from "../ui/Table";
import { useToast } from "../ui/Toast";

const tick = "size-5 shrink-0 accent-obsidian";
type Draft = Omit<SupportField, "id" | "options" | "min" | "max" | "help"> & { key: string; id?: string; help: string; options: string; min: string; max: string };
const draftOf = (f: SupportField): Draft => ({ ...f, key: f.id, help: f.help ?? "", options: f.options.join("\n"), min: f.min === null ? "" : String(f.min), max: f.max === null ? "" : String(f.max) });

function CategoryForm({ was, next, onClose }: { was?: SupportCategory; next: number; onClose: () => void }) {
  const [name, setName] = useState(was?.name ?? "");
  const [description, setDescription] = useState(was?.description ?? "");
  const [isActive, setActive] = useState(was?.isActive ?? true);
  const [position, setPosition] = useState(String(was?.displayOrder ?? next));
  const [fields, setFields] = useState<Draft[]>(() => (was?.fields ?? []).map(draftOf));
  const [problem, setProblem] = useState<string>();
  const toast = useToast();
  const save = useSend((input: object) => supportApi.saveCategory(was?.id, input));
  const edit = (key: string, changes: Partial<Draft>) => setFields((list) => list.map((f) => (f.key === key ? { ...f, ...changes } : f)));
  const move = (i: number, by: number) => setFields((list) => { const copy = [...list]; copy.splice(i + by, 0, ...copy.splice(i, 1)); return copy; });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (save.isPending) return;
    const amount = (value: string) => (value.trim() ? Number(value) : null);
    const limited = (type: Draft["type"]) => type === "TEXT" || type === "LONG_TEXT" || type === "NUMBER";
    const parsed = categoryInput.safeParse({
      name, description, isActive, displayOrder: Number(position),
      fields: fields.map((f) => ({ id: f.id, label: f.label, type: f.type, required: f.required, help: f.help, options: f.type === "SELECT" ? [...new Set(f.options.split("\n").map((o) => o.trim()).filter(Boolean))] : [], min: limited(f.type) ? amount(f.min) : null, max: limited(f.type) ? amount(f.max) : null })),
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0]!;
      return setProblem(issue.path[0] === "fields" && typeof issue.path[1] === "number" ? `Question ${issue.path[1] + 1}: ${issue.message}` : issue.path[0] === "displayOrder" ? "Position: enter a whole number from 0 to 999." : issue.message);
    }
    setProblem(undefined);
    try {
      await save.mutateAsync(parsed.data);
      toast("Category saved");
      onClose();
    } catch (error) {
      setProblem(messageOf(error));
    }
  };
  return (
    <Modal title={was ? "Edit category" : "New category"} wide onClose={onClose} busy={save.isPending}>
      <form onSubmit={submit} noValidate method="post" className="space-y-5">
        <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        <Input label="Description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} hint="Shown under the name." />
        <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
          <Input label="Position in the list" value={position} onChange={(e) => setPosition(e.target.value)} inputMode="numeric" className="w-40" />
          <label className="flex min-h-11 items-center gap-2.5"><input type="checkbox" checked={isActive} onChange={(e) => setActive(e.target.checked)} className={tick} />Participants can choose it</label>
        </div>
        <fieldset>
          <legend className="text-lg font-semibold">Questions</legend>
          <p className="text-sm text-muted">Asked besides the subject, description and contact email. Tickets that exist keep the answers they have.</p>
          <ol className="mt-3 space-y-4">
            {fields.map((f, i) => (
              <li key={f.key} className="space-y-4 rounded-card bg-studio p-4">
                <div className="flex items-center justify-between"><span className="font-medium">Question {i + 1}</span><span className="flex">
                  <IconButton label={`Move question ${i + 1} up`} disabled={!i} onClick={() => move(i, -1)} className="disabled:opacity-30"><ArrowUp size={18} /></IconButton>
                  <IconButton label={`Move question ${i + 1} down`} disabled={i === fields.length - 1} onClick={() => move(i, 1)} className="disabled:opacity-30"><ArrowDown size={18} /></IconButton>
                  <IconButton label={`Remove question ${i + 1}`} onClick={() => setFields((list) => list.filter((x) => x.key !== f.key))}><Trash2 size={18} /></IconButton>
                </span></div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input label="Question" value={f.label} onChange={(e) => edit(f.key, { label: e.target.value })} maxLength={80} />
                  <Select label="Kind of answer" value={f.type} onChange={(e) => edit(f.key, { type: e.target.value as Draft["type"] })} options={options(supportFieldTypes).map(([value, label]) => [value, value === "SELECT" ? "One of a list" : value === "TEXT" ? "Short text" : label] as const)} />
                </div>
                <Input label="Help text (optional)" value={f.help} onChange={(e) => edit(f.key, { help: e.target.value })} maxLength={200} />
                {f.type === "SELECT" && <div><label className="mb-1.5 block font-medium" htmlFor={`options-${f.key}`}>Options, one on each line</label><textarea id={`options-${f.key}`} className="field" rows={4} value={f.options} onChange={(e) => edit(f.key, { options: e.target.value })} /></div>}
                {(f.type === "TEXT" || f.type === "LONG_TEXT" || f.type === "NUMBER") && <div className="grid grid-cols-2 gap-4">{(["min", "max"] as const).map((side) => <Input key={side} label={`${side === "min" ? "Least" : "Most"} ${f.type === "NUMBER" ? "allowed" : "characters"}`} value={f[side]} onChange={(e) => edit(f.key, { [side]: e.target.value })} inputMode="numeric" placeholder="No limit" />)}</div>}
                <label className="flex min-h-11 items-center gap-2.5"><input type="checkbox" checked={f.required} onChange={(e) => edit(f.key, { required: e.target.checked })} className={tick} />Must be answered</label>
              </li>
            ))}
          </ol>
          <Button variant="secondary" size="sm" className="mt-4" disabled={fields.length >= 20} onClick={() => setFields((list) => [...list, { key: crypto.randomUUID(), label: "", type: "TEXT", required: false, help: "", options: "", min: "", max: "" }])}><Plus size={16} aria-hidden />Add a question</Button>
        </fieldset>
        <FormError>{problem}</FormError>
        <ModalActions><Button variant="secondary" onClick={onClose} disabled={save.isPending}>Cancel</Button><Button type="submit" pending={save.isPending && "Saving"}>Save category</Button></ModalActions>
      </form>
    </Modal>
  );
}

function Categories() {
  const query = useSupportCategories();
  const [open, setOpen] = useState<{ was?: SupportCategory }>();
  const next = Math.max(0, ...(query.data ?? []).map((c) => c.displayOrder)) + 1;
  return (
    <Card title="Categories" note="What participants choose from, and what each one asks." flush action={<Button size="sm" disabled={!query.data} onClick={() => setOpen({})}><Plus size={16} aria-hidden />New category</Button>}>
      <Loaded query={query}>
        {(rows) => <Table caption="Categories" rows={rows} rowKey={(c) => c.id} empty={<Empty title="No categories yet.">Without one, participants can&apos;t submit a ticket.</Empty>} columns={[
          { title: "Name", lead: true, cell: (c) => <><span className="font-semibold">{c.name}</span><span className="block text-sm text-muted">{c.description}</span></> },
          { title: "Questions", cell: (c) => c.fields.map((f) => f.label).join(", ") || "None" },
          { title: "Shown", cell: (c) => <Badge tone={c.isActive ? "solid" : "outline"}>{c.isActive ? "Shown" : "Hidden"}</Badge> },
          { title: "Actions", cell: (c) => <div className="flex justify-end"><Button size="sm" variant="secondary" onClick={() => setOpen({ was: c })}>Edit<span className="sr-only"> {c.name}</span></Button></div> },
        ]} />}
      </Loaded>
      {open && <CategoryForm was={open.was} next={next} onClose={() => setOpen(undefined)} />}
    </Card>
  );
}

function AgentForm({ agent, categories, onClose }: { agent: SupportAgent; categories: SupportCategory[]; onClose: () => void }) {
  const [chosen, setChosen] = useState(agent.categoryIds);
  const toast = useToast();
  const save = useSend(() => supportApi.setAgent(agent.id, chosen));
  return (
    <Modal title={`Support for ${agent.name}`} onClose={onClose} busy={save.isPending}>
      <p className="mb-4">They can read and answer every ticket in the categories you tick. Without any, they see only tickets assigned to them.</p>
      {categories.map((c) => <label key={c.id} className="flex min-h-11 items-center gap-2.5"><input type="checkbox" checked={chosen.includes(c.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, c.id] : chosen.filter((id) => id !== c.id))} className={tick} />{c.name}</label>)}
      <FormError>{save.error ? messageOf(save.error) : undefined}</FormError>
      <ModalActions><Button variant="secondary" onClick={onClose} disabled={save.isPending}>Cancel</Button><Button pending={save.isPending && "Saving"} onClick={() => save.mutate(undefined, { onSuccess: () => { toast("Saved"); onClose(); } })}>Save</Button></ModalActions>
    </Modal>
  );
}

function Agents() {
  const query = useSupportAgents();
  const categories = useSupportCategories().data ?? [];
  const [open, setOpen] = useState<SupportAgent>();
  return (
    <Card title="Support agents" note="Admins handle every ticket. Organisers handle the categories you give them." flush>
      <Loaded query={query}>
        {(people) => <Table caption="Support agents" rows={people.filter((a) => a.role === "STAFF")} rowKey={(a) => a.id} empty={<Empty title="There are no organiser accounts yet.">Add them under Settings.</Empty>} columns={[
          { title: "Name", lead: true, cell: (a) => <><span className="font-semibold">{a.name}</span><span className="block text-sm text-muted [overflow-wrap:anywhere]">{a.email}</span></> },
          { title: "Handles", cell: (a) => categories.filter((c) => a.categoryIds.includes(c.id)).map((c) => c.name).join(", ") || <span className="text-muted">Only tickets assigned to them</span> },
          { title: "Actions", cell: (a) => <div className="flex justify-end"><Button size="sm" variant="secondary" onClick={() => setOpen(a)}>Change<span className="sr-only"> what {a.name} handles</span></Button></div> },
        ]} />}
      </Loaded>
      {open && <AgentForm agent={open} categories={categories} onClose={() => setOpen(undefined)} />}
    </Card>
  );
}

function Rules({ was }: { was: SupportSettings }) {
  const [form, setForm] = useState({ maxFileMb: String(was.maxFileMb), maxFiles: String(was.maxFiles), autoCloseDays: String(was.autoCloseDays ?? ""), reopenDays: String(was.reopenDays), replyStatus: was.replyStatus as string });
  const [problem, setProblem] = useState<string>();
  const toast = useToast();
  const save = useSend((input: object) => supportApi.saveSettings(input));
  const names = { maxFileMb: "Largest file", maxFiles: "Files at a time", autoCloseDays: "Close after", reopenDays: "Reopen within" } as Record<string, string>;
  const number = (key: "maxFileMb" | "maxFiles" | "autoCloseDays" | "reopenDays", label: string, hint: string) => <Input label={label} hint={hint} inputMode="numeric" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const n = (value: string) => (value.trim() ? Number(value) : NaN);
    const parsed = supportSettingsInput.safeParse({ maxFileMb: n(form.maxFileMb), maxFiles: n(form.maxFiles), autoCloseDays: form.autoCloseDays.trim() ? n(form.autoCloseDays) : null, reopenDays: n(form.reopenDays), replyStatus: form.replyStatus });
    if (!parsed.success) return setProblem(`${names[String(parsed.error.issues[0]!.path[0])] ?? "Status"}: ${/^Enter/.test(parsed.error.issues[0]!.message) ? parsed.error.issues[0]!.message : "Enter a whole number."}`);
    setProblem(undefined);
    save.mutate(parsed.data, { onSuccess: () => toast("Rules saved"), onError: (error) => setProblem(messageOf(error)) });
  };
  return (
    <form onSubmit={submit} noValidate method="post">
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        {number("autoCloseDays", "Close resolved tickets after (days)", "Leave empty to close them by hand.")}
        {number("reopenDays", "Closed tickets can be reopened for (days)", "By replying. 0: never.")}
        <Select label="A participant's reply sets the status to" value={form.replyStatus} onChange={(e) => setForm({ ...form, replyStatus: e.target.value })} options={[["OPEN", "Open"], ["IN_PROGRESS", "In progress"]]} hint="When the ticket was waiting for them, resolved or closed." />
        {number("maxFiles", "Files at a time", "0 to 10. 0: no files.")}
        {number("maxFileMb", "Largest file (MB)", "1 to 4.")}
      </div>
      <FormError>{problem}</FormError>
      <Button type="submit" className="mt-6" pending={save.isPending && "Saving"}>Save rules</Button>
    </form>
  );
}

function Emails() {
  const query = useSupportEmails();
  const toast = useToast();
  const retry = useSend((id: string) => supportApi.retryEmail(id));
  return (
    <Card title="Emails that haven't gone out" flush>
      <Loaded query={query} rows={2}>
        {({ ready, unsent }) => (
          <>
            {!ready && <Empty title="This server can't send email yet.">Tickets work without it, and participants see everything in the portal. To send email too, set the SMTP settings listed in .env.example, then restart or redeploy.</Empty>}
            {ready && !unsent.length && <Empty title="Everything has been sent." />}
            {unsent.length > 0 && <Table caption="Emails that haven't gone out" rows={unsent} rowKey={(e) => e.id} pageSize={10} empty={null} columns={[
              { title: "Email", lead: true, cell: (e) => <Link href={`/ops/support/${e.ticketId}`} className="link font-medium">{e.subject}</Link> },
              { title: "To", cell: (e) => <span className="[overflow-wrap:anywhere]">{e.recipient}</span> },
              { title: "Written", cell: (e) => formatDateTime(e.createdAt) },
              { title: "State", cell: (e) => <><Badge tone={e.deliveryStatus === "FAILED" ? "strong" : "outline"}>{e.deliveryStatus === "FAILED" ? `Failed, ${plural(e.attempts, "try", "tries")}` : words(e.deliveryStatus)}</Badge>{e.errorMessage && <span className="mt-1 block text-sm text-muted [overflow-wrap:anywhere]">{e.errorMessage}</span>}</> },
              { title: "Actions", cell: (e) => ready && e.deliveryStatus !== "SENDING" ? <div className="flex justify-end"><Button size="sm" variant="secondary" disabled={retry.isPending} onClick={() => retry.mutate(e.id, { onSuccess: () => toast("Trying again"), onError: (error) => toast(messageOf(error)) })}>Try again</Button></div> : null },
            ]} />}
          </>
        )}
      </Loaded>
    </Card>
  );
}

const hours = (value: number | null) => (value === null ? "None yet" : value < 1 ? "Under 1 hour" : value < 48 ? plural(Math.round(value), "hour") : plural(Math.round(value / 24), "day"));

export function SupportSettingsPage() {
  const metrics = useSupportMetrics();
  const settings = useSupportSettings();
  if (isMock) return <LiveOnly title="Manage support" />;
  return (
    <>
      <p className="mb-5"><Link href="/ops/support" className="link text-sm">All tickets</Link></p>
      <PageHeader title="Manage support" />
      <div className="space-y-4">
        <Loaded query={metrics} rows={2}>
          {(m) => (
            <>
              <StatStrip stats={[{ label: "Tickets in all", value: m.total }, { label: "Not finished", value: m.open + m.inProgress + m.waiting }, { label: "Resolved or closed", value: m.resolved + m.closed }, { label: "First reply", note: "Usually within", value: hours(m.firstReplyHours) }, { label: "Resolved", note: "Usually within", value: hours(m.resolutionHours) }]} />
              {m.byCategory.length > 0 && <Card title="By category" flush><Table caption="Tickets by category" rows={m.byCategory} rowKey={(c) => c.name} empty={null} columns={[{ title: "Category", lead: true, sort: (c) => c.name, cell: (c) => <span className="font-semibold">{c.name}</span> }, { title: "Tickets", numeric: true, sort: (c) => c.total, cell: (c) => c.total }, { title: "Not finished", numeric: true, sort: (c) => c.active, cell: (c) => c.active }]} /></Card>}
            </>
          )}
        </Loaded>
        <Categories />
        <Agents />
        <Card title="Rules"><Loaded query={settings} rows={3}>{(was) => <Rules was={was} />}</Loaded></Card>
        <Emails />
      </div>
    </>
  );
}
