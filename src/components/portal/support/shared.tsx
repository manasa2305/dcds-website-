"use client";

import { FileText, Paperclip, X } from "lucide-react";
import { useState } from "react";
import { supportApi, type Side } from "@/lib/api/support";
import { cx } from "@/lib/utils/cx";
import { formatDateTime, formatSize } from "@/lib/utils/format";
import { SUPPORT_TYPES, type OpsTicketDetail, type TicketDetail, type TicketStatus } from "@/types/support";
import { Badge } from "../../ops/ui/Badge";
import { IconButton } from "../../ops/ui/Button";
import { Prose } from "../parts";
import { OpenFile } from "../OpenFile";

export const statusNames: Record<TicketStatus, string> = { OPEN: "Open", IN_PROGRESS: "In progress", WAITING_FOR_USER: "Waiting for user", RESOLVED: "Resolved", CLOSED: "Closed" };
const tones = { OPEN: "strong", IN_PROGRESS: "outline", WAITING_FOR_USER: "strong", RESOLVED: "solid", CLOSED: "soft" } as const;
export function TicketBadge({ status, own }: { status: TicketStatus; /** Seen by the participant, so "user" is "you". */ own?: boolean }) {
  return <Badge tone={tones[status]}>{own && status === "WAITING_FOR_USER" ? "Waiting for you" : statusNames[status]}</Badge>;
}
export const statusOptions = Object.entries(statusNames) as [TicketStatus, string][];

/** Files to send, with their names, until the form is sent. The server looks at their contents again. */
export function FilePicker({ files, onChange, maxFiles, maxFileMb, disabled }: { files: File[]; onChange: (files: File[]) => void; maxFiles: number; maxFileMb: number; disabled?: boolean }) {
  const [problem, setProblem] = useState<string>();
  if (!maxFiles) return null;
  const add = (chosen: File[]) => {
    const wrong = chosen.map((file) => (!(file.type in SUPPORT_TYPES) ? `${file.name} isn't a JPG, PNG, WebP or PDF file.` : file.size > maxFileMb * 1024 * 1024 ? `${file.name} is ${formatSize(file.size)}. The most is ${maxFileMb} MB.` : !file.size ? `${file.name} is empty.` : undefined));
    const good = chosen.filter((_, i) => !wrong[i]);
    const room = maxFiles - files.length;
    setProblem(wrong.find(Boolean) ?? (good.length > room ? `The most is ${maxFiles} files.` : undefined));
    onChange([...files, ...good.slice(0, room)]);
  };
  return (
    <div>
      <label className={cx("inline-flex min-h-11 items-center gap-2 rounded-full px-5 font-[560] shadow-[inset_0_0_0_1.5px_var(--color-edge)] transition-shadow focus-within:shadow-[inset_0_0_0_2px_var(--color-obsidian)] hover:shadow-[inset_0_0_0_1.5px_var(--color-obsidian)]", (disabled || files.length >= maxFiles) && "pointer-events-none opacity-40")}>
        <Paperclip size={18} aria-hidden />Add files
        <input type="file" multiple accept={Object.values(SUPPORT_TYPES).join(",")} disabled={disabled || files.length >= maxFiles} className="sr-only" onChange={(e) => { add([...(e.target.files ?? [])]); e.target.value = ""; }} />
      </label>
      <p className="mt-1.5 text-sm text-muted">Optional. JPG, PNG, WebP or PDF, up to {maxFiles} files of {maxFileMb} MB.</p>
      {problem && <p role="alert" className="mt-1.5 text-sm font-medium">{problem}</p>}
      {files.length > 0 && (
        <ul className="mt-3 max-w-xl">
          {files.map((file, i) => (
            <li key={`${file.name}-${i}`} className="flex items-center gap-3 border-b border-line py-1 last:border-0">
              <FileText size={18} aria-hidden className="shrink-0" />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{file.name} <span className="text-sm text-muted">{formatSize(file.size)}</span></span>
              <IconButton label={`Remove ${file.name}`} disabled={disabled} onClick={() => { setProblem(undefined); onChange(files.filter((_, at) => at !== i)); }}><X size={18} /></IconButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type Entry = { id: string; from: "USER" | "SUPPORT"; name: string; text: string; at: string; note?: boolean; messageId: string | null };

/** The whole conversation, beginning with what the ticket said. The same for both sides, except for names and notes. */
export function Conversation({ detail, side }: { detail: TicketDetail | OpsTicketDetail; side: Side }) {
  const { ticket, attachments } = detail;
  const user = "requesterName" in ticket ? ticket.requesterName : "You";
  const entries: Entry[] = [
    { id: "first", from: "USER", name: user, text: ticket.description, at: ticket.createdAt, messageId: null },
    ...detail.messages.map((m) => ({
      id: m.id, from: m.senderRole, text: m.message, at: m.createdAt, messageId: m.id, note: "isInternalNote" in m && m.isInternalNote,
      name: m.senderRole === "USER" ? user : "senderName" in m ? `${m.senderName ?? "Support"}${m.isMine ? " (you)" : ""}` : "DSCS support",
    })),
  ];
  return (
    <ol className="space-y-4">
      {entries.map((entry) => {
        const files = attachments.filter((file) => file.messageId === entry.messageId);
        return (
          <li key={entry.id} className={cx("rounded-card p-5", entry.note ? "border-[1.5px] border-dashed border-obsidian" : entry.from === "SUPPORT" ? "bg-obsidian text-white" : "bg-studio", (entry.from === "USER") === (side === "portal") ? "sm:ml-12" : "sm:mr-12")}>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="font-semibold [overflow-wrap:anywhere]">{entry.name}</span>
              {side === "ops" && (entry.from === "SUPPORT" && !entry.note ? <span className="text-sm font-medium">Public reply</span> : <Badge tone="outline">{entry.note ? "Internal note" : "Participant"}</Badge>)}
              <time dateTime={entry.at} className={cx("text-sm", entry.from === "SUPPORT" && !entry.note ? "text-silver" : "text-muted")}>{formatDateTime(entry.at)}</time>
            </p>
            {/* Only what support writes turns into links: an organiser shouldn't open a stranger's by accident. */}
            {entry.from === "SUPPORT" ? <Prose className="mt-2">{entry.text}</Prose> : <p className="mt-2 max-w-[68ch] [overflow-wrap:anywhere] whitespace-pre-line">{entry.text}</p>}
            {files.length > 0 && <ul className="mt-3 space-y-1.5">{files.map((file) => <li key={file.id} className="flex items-start gap-2"><Paperclip size={16} aria-hidden className="mt-0.5 shrink-0" /><span><OpenFile ask={() => supportApi.file(side, file.id)}>{file.originalFilename}</OpenFile> <span className="text-sm">{formatSize(file.fileSize)}</span></span></li>)}</ul>}
          </li>
        );
      })}
    </ol>
  );
}
