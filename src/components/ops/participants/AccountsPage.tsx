"use client";

import { Download, FileUp } from "lucide-react";
import { useEffect, useState } from "react";
import { isMock, messageOf } from "@/lib/api";
import { portalApi } from "@/lib/api/portal";
import { parseAccounts } from "@/lib/csv/accounts";
import { downloadAccountTemplate, downloadLogins } from "@/lib/csv/export";
import { useAccounts, useSend } from "@/lib/hooks/portal";
import { plural } from "@/lib/utils/format";
import { MAX_CREATE } from "@/lib/validations/accounts";
import type { AccountResult, AccountRow, ParticipantAccount } from "@/types/portal";
import { StatStrip } from "../dashboard/StatCard";
import { LiveOnly } from "../portal/PaymentsPage";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card, PageHeader } from "../ui/Card";
import { FormError, SearchInput } from "../ui/Input";
import { Modal, ModalActions } from "../ui/Modal";
import { Select } from "../ui/Select";
import { Empty, Loaded } from "../ui/States";
import { Table, type Column } from "../ui/Table";

const outcomes = {
  FAILED: ["strong", "Failed"], DUPLICATE: ["outline", "Duplicate"], READY: ["soft", "Ready"], CREATED: ["solid", "Created"], RENEWED: ["solid", "New password"], LINKED: ["solid", "Linked"],
} as const satisfies Record<AccountResult["outcome"], readonly [string, string]>;
/** What needs attention comes first. */
const order = Object.keys(outcomes);
/** The first row of a file is line 2, below the titles. */
type Result = AccountResult & { line: number };

const resultColumns: Column<Result>[] = [
  { title: "Line", numeric: true, sort: (r) => r.line, cell: (r) => r.line },
  { title: "Name", lead: true, sort: (r) => r.name, cell: (r) => <><span className="font-semibold">{r.name || "No name"}</span><span className="block text-sm text-muted">{r.registrationNumber}</span></> },
  { title: "Email", sort: (r) => r.email, cell: (r) => <span className="[overflow-wrap:anywhere]">{r.email}</span> },
  { title: "Result", sort: (r) => order.indexOf(r.outcome), cell: (r) => <Badge tone={outcomes[r.outcome][0]}>{outcomes[r.outcome][1]}</Badge> },
  { title: "Details", cell: (r) => r.message },
];

function Results({ results }: { results: Result[] }) {
  const count = (...wanted: AccountResult["outcome"][]) => results.filter((r) => wanted.includes(r.outcome)).length;
  const ready = count("READY");
  return (
    <>
      <StatStrip stats={[
        ready || !count("CREATED", "RENEWED", "LINKED") ? { label: "Ready", value: ready } : { label: "Successful", value: count("CREATED", "RENEWED", "LINKED") },
        { label: "Duplicates", value: count("DUPLICATE") }, { label: "Failed", value: count("FAILED") },
      ]} />
      <Table caption="Results" columns={resultColumns} rows={[...results].sort((a, b) => order.indexOf(a.outcome) - order.indexOf(b.outcome) || a.line - b.line)} rowKey={(r) => String(r.line)} pageSize={10} empty={null} />
    </>
  );
}

/** Choose a file, look over what would happen, make the accounts, then download the logins. */
function Provision() {
  const [file, setFile] = useState<{ name: string; rows: AccountRow[] }>();
  const [renew, setRenew] = useState(false);
  const [results, setResults] = useState<Result[]>();
  const [step, setStep] = useState<"choose" | "checking" | "checked" | "creating" | "done">("choose");
  const [problem, setProblem] = useState<string>();
  const [saved, setSaved] = useState(true);
  const send = useSend(portalApi.provision);
  const busy = step === "checking" || step === "creating";

  // The passwords are only on this page, so leaving it by accident would lose them.
  const atRisk = step === "creating" || !saved;
  useEffect(() => {
    if (!atRisk) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [atRisk]);

  const check = async (chosen: { name: string; rows: AccountRow[] }, alsoRenew: boolean) => {
    setFile(chosen);
    setResults(undefined);
    setProblem(undefined);
    setStep("checking");
    try {
      const answer = await send.mutateAsync({ rows: chosen.rows, check: true, renew: alsoRenew });
      setResults(answer.map((r, i) => ({ ...r, line: i + 2 })));
      setStep("checked");
    } catch (error) {
      setProblem(messageOf(error));
      setStep("choose");
    }
  };
  const read = async (chosen: File | undefined) => {
    if (!chosen || busy || !saved) return;
    const list = await parseAccounts(chosen).catch(() => ({ rows: [], problem: "That file couldn't be read. Save it as CSV and try again." }));
    if (list.problem) {
      setFile(undefined);
      setResults(undefined);
      setStep("choose");
      setProblem(list.problem);
    } else await check({ name: chosen.name, rows: list.rows }, renew);
  };

  const create = async () => {
    if (!results) return;
    setStep("creating");
    setProblem(undefined);
    const now = [...results];
    const todo = now.filter((r) => r.outcome === "READY");
    try {
      for (let i = 0; i < todo.length; i += MAX_CREATE) {
        const part = todo.slice(i, i + MAX_CREATE);
        const answer = await send.mutateAsync({ rows: part.map(({ name, email, registrationNumber }) => ({ name, email, registrationNumber })), check: false, renew });
        part.forEach((row, k) => (now[now.findIndex((r) => r.line === row.line)] = { ...answer[k], line: row.line }));
        if (answer.some((r) => r.temporaryPassword)) setSaved(false);
        setResults([...now]);
      }
    } catch (error) {
      setProblem(`${messageOf(error)} The rows still marked Ready may not be done. Download the logins you have, then upload the file again with new passwords for people who haven't logged in turned on.`);
    }
    setStep("done");
  };

  const ready = results?.filter((r) => r.outcome === "READY").length ?? 0;
  const logins = results?.filter((r) => ["CREATED", "RENEWED", "LINKED"].includes(r.outcome)) ?? [];
  const total = logins.length + ready;
  return (
    <Card title="Create accounts from a CSV file" note="For people who are already registered. Import them under Participants first." flush>
      <div className="px-6 pb-6">
        <p>The file needs the columns Participant Name, Email Address and VIT Registration ID, and all three must match the registration. Other columns are ignored. <button type="button" className="link" onClick={downloadAccountTemplate}>Download a template</button></p>
        {(step === "choose" || step === "checking" || step === "checked") && (
          <>
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { e.preventDefault(); void read(e.dataTransfer.files[0]); }}
              className="mt-5 flex flex-col items-center gap-2 rounded-card border-[1.5px] border-dashed border-edge px-6 py-9 text-center transition-colors hover:border-obsidian hover:bg-studio has-focus-visible:border-obsidian has-focus-visible:bg-studio"
            >
              <FileUp size={26} aria-hidden />
              <span className="font-medium [overflow-wrap:anywhere]">{file ? file.name : "Choose a CSV file, or drop it here"}</span>
              {file && <span className="text-sm text-muted">Choose a different file</span>}
              <input type="file" accept=".csv,text/csv" className="sr-only" disabled={busy} onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            <label className="mt-5 flex items-start gap-3">
              <input type="checkbox" checked={renew} disabled={busy} onChange={(e) => { setRenew(e.target.checked); if (file) void check(file, e.target.checked); }} className="mt-1 size-4.5 shrink-0 accent-obsidian" />
              <span>Give new passwords to people who haven&apos;t logged in yet<span className="block text-sm text-muted">Their old temporary password stops working.</span></span>
            </label>
          </>
        )}
        <div role="status">
          {step === "checking" && <p className="mt-5 font-medium">Checking {plural(file?.rows.length ?? 0, "row")}</p>}
          {step === "checked" && <p className="mt-5 font-medium">{ready ? `${plural(ready, "account")} can be created. Nothing has been created yet.` : "Nobody in this file needs an account."}</p>}
          {step === "creating" && <p className="mt-5 font-medium">{logins.length} of {total} done. Keep this page open.</p>}
          {step === "done" && <p className="mt-5 font-medium">{logins.length ? "Download the logins now. The passwords can't be shown again once you leave this page." : "No accounts were created."}</p>}
        </div>
        <FormError>{problem}</FormError>
        <div className="mt-5 flex flex-wrap gap-3 empty:hidden">
          {(step === "checked" || step === "creating") && total > 0 && <Button onClick={() => void create()} pending={step === "creating" && "Creating"}>Create {plural(ready, "account")}</Button>}
          {step === "done" && logins.length > 0 && <Button onClick={() => { downloadLogins(logins); setSaved(true); }}><Download size={18} aria-hidden />Download logins</Button>}
          {step === "done" && <Button variant="secondary" disabled={!saved} onClick={() => { setStep("choose"); setFile(undefined); setResults(undefined); setProblem(undefined); send.reset(); }}>Upload another file</Button>}
        </div>
      </div>
      {results && <Results results={results} />}
    </Card>
  );
}

const statuses = { NONE: ["strong", "No account"], TEMPORARY: ["outline", "Hasn't logged in"], ACTIVE: ["solid", "Active"] } as const satisfies Record<ParticipantAccount["status"], readonly [string, string]>;

function NewPassword({ person, onClose }: { person: ParticipantAccount; onClose: () => void }) {
  const send = useSend(portalApi.newPassword);
  const login = send.data;
  return (
    <Modal title={login ? "New temporary password" : "Make a new password?"} onClose={onClose} busy={send.isPending}>
      {login ? (
        <>
          <p>Send this to {person.name} yourself. It can&apos;t be shown again, and they have to replace it when they log in.</p>
          <p className="mt-5 rounded-field bg-studio px-4 py-3 font-mono text-lg select-all">{login.temporaryPassword}</p>
          <ModalActions><Button variant="secondary" onClick={() => downloadLogins([login])}>Download</Button><Button onClick={onClose}>Done</Button></ModalActions>
        </>
      ) : (
        <>
          <p>{person.name}&apos;s current password stops working, and they are logged out everywhere.</p>
          <FormError>{send.error ? messageOf(send.error) : undefined}</FormError>
          <ModalActions><Button variant="secondary" onClick={onClose} disabled={send.isPending}>Cancel</Button><Button onClick={() => send.mutate(person.participantId)} pending={send.isPending && "Making it"}>Make new password</Button></ModalActions>
        </>
      )}
    </Modal>
  );
}

function Status() {
  const query = useAccounts();
  const [search, setSearch] = useState("");
  const [event, setEvent] = useState("");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState<ParticipantAccount>();
  const columns: Column<ParticipantAccount>[] = [
    { title: "Name", lead: true, sort: (a) => a.name, cell: (a) => <span className="font-semibold">{a.name}</span> },
    { title: "Email", sort: (a) => a.email, cell: (a) => <span className="[overflow-wrap:anywhere]">{a.email || "None"}</span> },
    { title: "Registrations", cell: (a) => a.registrations.map((r) => <span key={r.eventId} className="block">{r.registrationNumber}<span className="text-sm text-muted"> · {r.eventName}</span></span>) },
    { title: "Account", sort: (a) => a.status, cell: (a) => <Badge tone={statuses[a.status][0]}>{statuses[a.status][1]}</Badge> },
    { title: "Actions", cell: (a) => a.status !== "NONE" && <div className="flex justify-end"><Button size="sm" variant="secondary" onClick={() => setOpen(a)}>New password<span className="sr-only"> for {a.name}</span></Button></div> },
  ];
  return (
    <Card title="Everyone registered" flush>
      <Loaded query={query}>
        {(all) => {
          const events = [...new Map(all.flatMap((a) => a.registrations.map((r) => [r.eventId, r.eventName] as const)))];
          const wanted = search.trim().toLowerCase();
          const shown = all.filter((a) => (!status || a.status === status) && (!event || a.registrations.some((r) => r.eventId === event)) && [a.name, a.email, ...a.registrations.map((r) => r.registrationNumber)].some((text) => text.toLowerCase().includes(wanted)));
          return (
            <>
              <div className="flex flex-wrap items-end gap-4 px-6 pt-2 pb-5">
                <SearchInput label="Find a person" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full sm:w-64" />
                <Select label="Event" value={event} onChange={(e) => setEvent(e.target.value)} options={[["", "All events"], ...events]} className="min-w-40 max-sm:flex-1" />
                <Select label="Account" value={status} onChange={(e) => setStatus(e.target.value)} options={[["", "All"], ...Object.entries(statuses).map(([id, [, label]]) => [id, label] as const)]} className="min-w-36 max-sm:flex-1" />
              </div>
              <Table caption="Participant accounts" columns={columns} rows={shown} rowKey={(a) => a.participantId} empty={<Empty title={all.length ? "Nobody matches." : "Nobody is registered yet."}>{all.length ? undefined : "Import people under Participants first."}</Empty>} />
            </>
          );
        }}
      </Loaded>
      {open && <NewPassword person={open} onClose={() => setOpen(undefined)} />}
    </Card>
  );
}

export function AccountsPage() {
  if (isMock) return <LiveOnly title="Participant accounts" />;
  return (
    <>
      <PageHeader title="Participant accounts" lead="Create logins for registered participants, then send them out yourself. Nothing is emailed from here." />
      <div className="space-y-4"><Provision /><Status /></div>
    </>
  );
}
