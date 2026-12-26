"use client";

import { FileUp } from "lucide-react";
import { useState } from "react";
import { downloadTemplate } from "@/lib/csv/export";
import { parseParticipants, type ParsedParticipants } from "@/lib/csv/participants";
import { messageOf } from "@/lib/api";
import { useImportParticipants } from "@/lib/hooks/mutations";
import { plural } from "@/lib/utils/format";
import type { ImportResult } from "@/types";
import { Button } from "../ui/Button";
import { FormError } from "../ui/Input";
import { Modal, ModalActions } from "../ui/Modal";

const LISTED = 50;

function Problems({ title, lines }: { title: string; lines: string[] }) {
  if (!lines.length) return null;
  return (
    <div className="mt-5">
      <p className="font-medium">{title}</p>
      <ul className="mt-2 max-h-48 overflow-y-auto rounded-field bg-studio px-4 py-2 text-sm">
        {lines.slice(0, LISTED).map((line, i) => <li key={i} className="py-1">{line}</li>)}
        {lines.length > LISTED && <li className="py-1 text-muted">and {lines.length - LISTED} more</li>}
      </ul>
    </div>
  );
}

/** Choose a file, look over what was read from it, then import. */
export function ImportDialog({ eventId, eventName, onClose }: { eventId: string; eventName: string; onClose: () => void }) {
  const send = useImportParticipants(eventId);
  const [file, setFile] = useState<{ name: string } & ParsedParticipants>();
  const [unreadable, setUnreadable] = useState(false);
  const [result, setResult] = useState<ImportResult>();

  const read = async (chosen: File | undefined) => {
    if (!chosen) return;
    setUnreadable(false);
    send.reset();
    try {
      setFile({ name: chosen.name, ...(await parseParticipants(chosen)) });
    } catch {
      setFile(undefined);
      setUnreadable(true);
    }
  };

  if (result) {
    return (
      <Modal title="Import finished" onClose={onClose}>
        <p className="figure text-3xl">{plural(result.imported, "participant")} imported</p>
        <Problems title={`${plural(result.skipped.length, "row")} left out by the server`} lines={result.skipped.map((s) => `${s.registrationNumber}: ${s.reason}`)} />
        <ModalActions><Button onClick={onClose}>Done</Button></ModalActions>
      </Modal>
    );
  }

  return (
    <Modal title="Import participants" onClose={onClose} busy={send.isPending}>
      <p>Add people to {eventName} from a CSV file with the columns name, registration number, email, phone and college. <button type="button" className="link" onClick={downloadTemplate}>Download a template</button></p>
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); if (!send.isPending) void read(e.dataTransfer.files[0]); }}
        className="mt-5 flex flex-col items-center gap-2 rounded-card border-[1.5px] border-dashed border-edge px-6 py-9 text-center transition-colors hover:border-obsidian hover:bg-studio has-focus-visible:border-obsidian has-focus-visible:bg-studio"
      >
        <FileUp size={26} aria-hidden />
        <span className="font-medium [overflow-wrap:anywhere]">{file ? file.name : "Choose a CSV file, or drop it here"}</span>
        {file && <span className="text-sm text-muted">Choose a different file</span>}
        <input type="file" accept=".csv,text/csv" className="sr-only" disabled={send.isPending} onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      <div role="status">
        {file && <p className="mt-5 font-medium">{file.rows.length ? `${plural(file.rows.length, "participant")} ready to import.` : "There is nobody to import in this file."}</p>}
      </div>
      {file && <Problems title={`${plural(file.problems.length, "problem")} found. These rows will be left out.`} lines={file.problems.map((p) => `Line ${p.line}: ${p.message}`)} />}
      <FormError>{unreadable ? "That file couldn't be read. Save it as CSV and try again." : send.error ? messageOf(send.error) : undefined}</FormError>
      <ModalActions>
        <Button variant="secondary" onClick={onClose} disabled={send.isPending}>Cancel</Button>
        <Button disabled={!file?.rows.length} pending={send.isPending && "Importing"} onClick={() => file && send.mutate(file.rows, { onSuccess: setResult })}>
          {file?.rows.length ? `Import ${plural(file.rows.length, "participant")}` : "Import"}
        </Button>
      </ModalActions>
    </Modal>
  );
}
