"use client";

import { Download, FileUp, Plus } from "lucide-react";
import { useCallback, useDeferredValue, useMemo, useState } from "react";
import { exportParticipants } from "@/lib/csv/export";
import { useDeleteParticipant } from "@/lib/hooks/mutations";
import { useParticipants } from "@/lib/hooks/queries";
import { can } from "@/lib/permissions";
import { plural } from "@/lib/utils/format";
import { matchParticipants } from "@/lib/utils/search";
import type { OpsEvent, Participant } from "@/types";
import { useUser } from "../layout/OpsShell";
import { Button } from "../ui/Button";
import { Card, PageHeader } from "../ui/Card";
import { SearchInput } from "../ui/Input";
import { ConfirmDialog } from "../ui/Modal";
import { Empty, Loaded } from "../ui/States";
import { useToast } from "../ui/Toast";
import { ImportDialog } from "./ImportDialog";
import { ParticipantDetails } from "./ParticipantDetails";
import { ParticipantForm } from "./ParticipantForm";
import { ParticipantTable } from "./ParticipantTable";

type Open = { what: "view" | "edit" | "delete"; id: string } | { what: "add" | "import" } | null;

function Delete({ participant: p, onClose }: { participant: Participant; onClose: () => void }) {
  const remove = useDeleteParticipant(p.eventId);
  const toast = useToast();
  return (
    <ConfirmDialog
      title="Delete participant?" confirm="Delete participant" working="Deleting" pending={remove.isPending} error={remove.error} onClose={onClose}
      onConfirm={() => remove.mutate(p.id, { onSuccess: () => { toast(`${p.name} deleted`); onClose(); } })}
    >
      <strong className="font-semibold">{p.name}</strong> ({p.code}) will be removed from this event and their QR pass will stop working. This can&apos;t be undone.
    </ConfirmDialog>
  );
}

export function ParticipantsPage({ event, search }: { event: OpsEvent; search: string }) {
  const people = useParticipants(event.id);
  const manager = can(useUser(), "participants:manage");
  const [text, setText] = useState(search);
  const [status, setStatus] = useState("");
  const [college, setCollege] = useState("");
  const [open, setOpen] = useState<Open>(null);
  const query = useDeferredValue(text);
  const close = () => setOpen(null);

  const all = people.data;
  const colleges = useMemo(() => [...new Set(all?.map((p) => p.college))].sort(), [all]);
  const shown = useMemo(
    () => matchParticipants(all ?? [], query).filter((p) => (!status || (status === "PRESENT") === Boolean(p.attendance)) && (!college || p.college === college)),
    [all, query, status, college],
  );
  const view = useCallback((p: Participant) => setOpen({ what: "view", id: p.id }), []);
  const edit = useCallback((p: Participant) => setOpen({ what: "edit", id: p.id }), []);
  const remove = useCallback((p: Participant) => setOpen({ what: "delete", id: p.id }), []);
  // Looked up each time, so an open panel shows a check-in made at another desk.
  const chosen = open && "id" in open ? all?.find((p) => p.id === open.id) : undefined;

  return (
    <>
      <PageHeader title="Participants" lead={all && `${plural(all.length, "person", "people")} registered for ${event.name}.`}>
        {manager && (
          <>
            <Button variant="secondary" onClick={() => setOpen({ what: "import" })}><FileUp size={18} aria-hidden />Import</Button>
            <Button variant="secondary" disabled={!shown.length} onClick={() => exportParticipants(event, shown)}><Download size={18} aria-hidden />Export</Button>
            <Button onClick={() => setOpen({ what: "add" })}><Plus size={18} aria-hidden />Add participant</Button>
          </>
        )}
      </PageHeader>
      <Card flush>
        <Loaded query={people} rows={10}>
          {(list) => list.length === 0 ? (
            <Empty title="Nobody is registered yet.">{manager ? "Add people one at a time, or import a CSV file." : "An admin can add participants."}</Empty>
          ) : (
            <>
              <div className="grid gap-3 px-6 pt-3 pb-4 sm:grid-cols-2 lg:grid-cols-[1fr_auto_auto]">
                <SearchInput label="Search participants" value={text} onChange={(e) => setText(e.target.value)} className="sm:max-lg:col-span-2" />
                <select aria-label="Attendance status" value={status} onChange={(e) => setStatus(e.target.value)} className="field">
                  <option value="">Present and absent</option><option value="PRESENT">Present</option><option value="ABSENT">Absent</option>
                </select>
                <select aria-label="College" value={college} onChange={(e) => setCollege(e.target.value)} className="field">
                  <option value="">All colleges</option>{colleges.map((name) => <option key={name}>{name}</option>)}
                </select>
              </div>
              <ParticipantTable event={event} people={shown} onView={view} onEdit={manager ? edit : undefined} onDelete={manager ? remove : undefined} />
            </>
          )}
        </Loaded>
      </Card>
      {open?.what === "add" && <ParticipantForm eventId={event.id} onClose={close} />}
      {open?.what === "import" && <ImportDialog eventId={event.id} eventName={event.name} onClose={close} />}
      {chosen && open?.what === "view" && <ParticipantDetails event={event} participant={chosen} onClose={close} onEdit={manager ? () => edit(chosen) : undefined} onDelete={manager ? () => remove(chosen) : undefined} />}
      {chosen && open?.what === "edit" && <ParticipantForm eventId={event.id} participant={chosen} onClose={close} />}
      {chosen && open?.what === "delete" && <Delete participant={chosen} onClose={close} />}
    </>
  );
}
