import { ArrowUpRight, Check } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "@/lib/utils/cx";
import { formatClock, formatDateTime, formatDay, formatTime, indiaDay } from "@/lib/utils/format";
import type { Announcement, Milestone, PortalEvent, Resource, Rule, ScheduleEntry } from "@/types/portal";
import { Badge } from "../ops/ui/Badge";
import { PriorityBadge, words } from "./labels";

/** What an organiser typed: their line breaks are kept and web addresses can be opened. Never treated as HTML. */
export function Prose({ children, className }: { children: string; className?: string }) {
  return (
    <p className={cx("max-w-[68ch] [overflow-wrap:anywhere] whitespace-pre-line", className)}>
      {children.split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)])/).map((part, i) => (i % 2 ? <a key={i} href={part} target="_blank" rel="noreferrer noopener" className="link">{part}</a> : part))}
    </p>
  );
}

export function Facts({ items }: { items: (readonly [string, ReactNode] | null | false)[] }) {
  return (
    <dl className="grid grid-cols-[fit-content(38%)_1fr] gap-x-6 gap-y-2.5 [overflow-wrap:anywhere]">
      {items.map((item) => item && <div key={item[0]} className="contents"><dt className="text-muted">{item[0]}</dt><dd>{item[1]}</dd></div>)}
    </dl>
  );
}

export const eventDates = (event: Pick<PortalEvent, "eventDate" | "endDate">) => (event.endDate && event.endDate !== event.eventDate ? `${formatDay(event.eventDate)} to ${formatDay(event.endDate)}` : formatDay(event.eventDate));
export const eventTimes = (event: Pick<PortalEvent, "startTime" | "endTime">) => `${formatClock(event.startTime)} to ${formatClock(event.endTime)}`;

export function Progress({ completed, total }: { completed: number; total: number }) {
  if (!total) return null;
  return (
    <div>
      <div className="h-1.5 overflow-hidden rounded-full bg-wash" aria-hidden><div className="h-full bg-obsidian transition-[width] duration-450 ease-dscs" style={{ width: `${(completed / total) * 100}%` }} /></div>
      <p className="mt-2 text-sm text-muted">{completed} of {total} milestones completed</p>
    </div>
  );
}

const range = (startAt: string, endAt: string | null) =>
  !endAt ? formatDateTime(startAt) : indiaDay(startAt) === indiaDay(endAt) ? `${formatDateTime(startAt)} to ${formatTime(endAt)}` : `${formatDateTime(startAt)} to ${formatDateTime(endAt)}`;

/** Filled is done, ringed is now, hollow is to come. The words say it too. */
export function Timeline({ milestones }: { milestones: Milestone[] }) {
  // When nothing is going on at this moment, the one to look forward to stands out instead.
  const next = milestones.some((m) => m.state === "CURRENT") ? undefined : milestones.find((m) => m.state === "UPCOMING")?.id;
  return (
    <ol>
      {milestones.map((m, i) => (
        <li key={m.id} aria-current={m.state === "CURRENT" ? "step" : undefined} className="relative flex gap-5 pb-7 last:pb-0">
          {i < milestones.length - 1 && <span aria-hidden className={cx("absolute top-7 bottom-0 left-[13px] w-0.5", m.state === "COMPLETED" ? "bg-obsidian" : "bg-line")} />}
          <span aria-hidden className={cx("relative mt-0.5 grid size-7 shrink-0 place-items-center rounded-full", m.state === "COMPLETED" ? "bg-obsidian text-white" : m.state === "CURRENT" ? "shadow-[inset_0_0_0_3px_var(--color-obsidian)]" : "bg-white shadow-[inset_0_0_0_1.5px_var(--color-edge)]")}>
            {m.state === "COMPLETED" ? <Check size={16} strokeWidth={2.5} /> : m.state === "CURRENT" ? <span className="size-2.5 rounded-full bg-obsidian" /> : null}
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className={m.state === "CURRENT" ? "font-semibold" : "font-medium"}>{m.title}</span>
              {m.state === "CURRENT" ? <Badge tone="solid">Now</Badge> : m.id === next ? <Badge>Next</Badge> : <span className="sr-only">{m.state === "COMPLETED" ? "Completed" : "Upcoming"}</span>}
            </p>
            <p className="text-sm text-muted"><time dateTime={m.startAt}>{range(m.startAt, m.endAt)}</time></p>
            {m.description && <Prose className="mt-1.5">{m.description}</Prose>}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** One list for each day. */
export function ScheduleList({ entries, titleClass = "text-lg font-semibold" }: { entries: ScheduleEntry[]; titleClass?: string }) {
  const days = [...new Set(entries.map((entry) => indiaDay(entry.startAt)))];
  return (
    <div className="space-y-9">
      {days.map((day, n) => (
        <section key={day}>
          <h3 className={titleClass}>{days.length > 1 && <span className="text-muted">Day {n + 1}, </span>}{formatDay(day)}</h3>
          <ol className="mt-3 border-t border-line">
            {entries.filter((entry) => indiaDay(entry.startAt) === day).map((entry) => (
              <li key={entry.id} className="grid gap-x-8 gap-y-1 border-b border-line py-4 sm:grid-cols-[11rem_1fr]">
                <p className="font-medium tabular-nums"><time dateTime={entry.startAt}>{formatTime(entry.startAt)}</time>{entry.endAt && ` to ${indiaDay(entry.endAt) === day ? formatTime(entry.endAt) : formatDateTime(entry.endAt)}`}</p>
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="font-semibold">{entry.title}</span><Badge>{words(entry.category)}</Badge></p>
                  {entry.venue && <p className="text-muted">{entry.venue}</p>}
                  {entry.description && <Prose className="mt-1.5">{entry.description}</Prose>}
                  {entry.notes && <div className="mt-2 border-l-2 border-obsidian pl-3 text-sm"><span className="font-medium">Note: </span><Prose className="inline">{entry.notes}</Prose></div>}
                </div>
              </li>
            ))}
          </ol>
        </section>
      ))}
    </div>
  );
}

export function Rules({ rules }: { rules: Rule[] }) {
  return (
    <div>
      {rules.map((rule, i) => (
        <details key={rule.id} open={i === 0} className="group border-b border-line last:border-0">
          <summary className="flex min-h-13 list-none items-center justify-between gap-4 py-3 font-medium [&::-webkit-details-marker]:hidden">
            {rule.title}
            <span aria-hidden className="text-xl leading-none transition-transform group-open:rotate-45">+</span>
          </summary>
          <div className="pb-5">
            <Prose>{rule.content}</Prose>
            <p className="mt-3 text-sm text-muted">Version {rule.version}, updated {formatDateTime(rule.updatedAt)}</p>
          </div>
        </details>
      ))}
    </div>
  );
}

export function Resources({ resources }: { resources: Resource[] }) {
  return (
    <ul>
      {resources.map((r) => (
        <li key={r.id} className="border-b border-line last:border-0">
          <a href={r.resourceUrl} target="_blank" rel="noreferrer noopener" className="flex items-start gap-4 py-3.5 transition-[padding] duration-300 ease-dscs hover:pl-2">
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="font-medium">{r.title}</span><Badge>{words(r.resourceType)}</Badge></span>
              {r.description && <span className="mt-0.5 block text-sm text-muted">{r.description}</span>}
              <span className="mt-0.5 block truncate text-sm text-muted">{new URL(r.resourceUrl).hostname}</span>
            </span>
            <ArrowUpRight size={18} aria-label="Opens in a new tab" className="mt-1 shrink-0" />
          </a>
        </li>
      ))}
    </ul>
  );
}

export function AnnouncementRow({ announcement: a, showEvent = true }: { announcement: Announcement; showEvent?: boolean }) {
  return (
    <li className="border-b border-line last:border-0">
      <Link href={`/portal/announcements/${encodeURIComponent(a.id)}`} className="block px-6 py-4 transition-colors hover:bg-studio">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          {!a.isRead && <span className="size-2.5 shrink-0 rounded-full bg-obsidian"><span className="sr-only">Unread</span></span>}
          <span className={a.isRead ? "font-medium" : "font-semibold"}>{a.title}</span>
          <PriorityBadge priority={a.priority} />
        </span>
        <span className="mt-1 line-clamp-2 max-w-[80ch] [overflow-wrap:anywhere] text-muted">{a.content}</span>
        <span className="mt-1.5 block text-sm text-muted">{[showEvent && (a.eventName ?? "All events"), words(a.category), formatDateTime(a.publishedAt)].filter(Boolean).join(" · ")}</span>
      </Link>
    </li>
  );
}
