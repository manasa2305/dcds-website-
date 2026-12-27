"use client";

import { CalendarDays, ChevronRight, MapPin, Ticket as TicketIcon, Users } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useMyEvents, usePublicEvent, usePublicEvents } from "@/lib/hooks/portal";
import { cx } from "@/lib/utils/cx";
import { formatDateTime, formatClock, formatDayMonth, formatMoney, formatWeekday, today } from "@/lib/utils/format";
import type { PortalEvent, PublicAnnouncement, PublicEvent, PublicEventPage } from "@/types/portal";
import { FilledPrint } from "../ops/brand/FilledPrint";
import { Badge } from "../ops/ui/Badge";
import { ButtonLink } from "../ops/ui/Button";
import { Card, PageHeader } from "../ops/ui/Card";
import { SearchInput } from "../ops/ui/Input";
import { Empty, Loaded } from "../ops/ui/States";
import { eventDates, eventTimes, Facts, Prose, Resources, Rules, ScheduleList, Timeline } from "./parts";
import { PortalStatus, PriorityBadge, words } from "./labels";
import { useViewer } from "./PortalShell";

/**
 * An event's picture, or the society's print when it has none or it doesn't load. Organisers give any
 * address on the web, so Next's image service, which needs a list of sites, can't be used.
 */
export function Cover({ event, className }: { event: Pick<PublicEvent, "bannerUrl">; className?: string }) {
  return (
    <div className={cx("relative overflow-hidden bg-obsidian text-white", className)}>
      <FilledPrint value={1} className="absolute top-1/2 left-1/2 h-[165%] w-auto max-w-none -translate-x-1/3 -translate-y-1/2 opacity-45" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {event.bannerUrl && <img src={event.bannerUrl} alt="" referrerPolicy="no-referrer" loading="lazy" className="absolute inset-0 size-full object-cover" onError={(e) => (e.currentTarget.hidden = true)} />}
    </div>
  );
}

export const teamWords = (event: Pick<PublicEvent, "teamMin" | "teamMax">) => (event.teamMax === 1 ? "Individual" : event.teamMin === event.teamMax ? `Teams of ${event.teamMax}` : event.teamMin === 1 ? `Alone, or in a team of up to ${event.teamMax}` : `Teams of ${event.teamMin} to ${event.teamMax}`);

const lastDay = (e: PublicEvent) => e.endDate ?? e.eventDate;
const isPast = (e: PublicEvent) => e.currentStatus === "COMPLETED" || (e.currentStatus !== "LIVE" && lastDay(e) < today());

function EventRow({ event, registered }: { event: PublicEvent; registered: boolean }) {
  return (
    <article className="relative flex gap-5 rounded-card bg-white p-4 transition-shadow hover:shadow-[0_0_0_1.5px_var(--color-obsidian)] sm:p-5">
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="text-muted">{formatClock(event.startTime)}{event.endDate && event.endDate !== event.eventDate && `, until ${formatDayMonth(event.endDate)}`}</p>
        <h3 className="mt-0.5 text-xl leading-snug font-semibold [overflow-wrap:anywhere] sm:text-2xl"><Link href={`/portal/events/${event.id}`} className="after:absolute after:inset-0 after:rounded-card">{event.name}</Link></h3>
        <p className="mt-2 flex items-center gap-2 text-muted"><MapPin size={16} aria-hidden className="shrink-0" />{event.venue}</p>
        {event.teamMax > 1 && <p className="mt-1 flex items-center gap-2 text-muted"><Users size={16} aria-hidden className="shrink-0" />{teamWords(event)}</p>}
        <div className="mt-auto flex flex-wrap gap-2 pt-4">
          {registered && <Badge tone="solid"><TicketIcon size={14} aria-hidden />You&apos;re registered</Badge>}
          <PortalStatus status={event.currentStatus} />
          {event.registrationFee > 0 && <Badge>{formatMoney(event.registrationFee)}</Badge>}
        </div>
      </div>
      <Cover event={event} className="size-24 shrink-0 rounded-field sm:size-40" />
    </article>
  );
}

/** The days down the side, and what is on each of them. */
function Days({ events, mine }: { events: PublicEvent[]; mine: Set<string> }) {
  const days = [...new Set(events.map((e) => e.eventDate))];
  return (
    <ol>
      {days.map((day) => (
        <li key={day} className="relative grid gap-x-10 gap-y-3 pb-9 last:pb-0 md:grid-cols-[9.5rem_1fr]">
          <h2 className="max-md:flex max-md:items-baseline max-md:gap-2"><span className="block text-lg font-semibold">{formatDayMonth(day)}{day.slice(0, 4) !== today().slice(0, 4) && ` ${day.slice(0, 4)}`}</span><span className="block text-muted">{day === today() ? "Today" : formatWeekday(day)}</span></h2>
          <span aria-hidden className="absolute top-3 bottom-0 left-[10.75rem] w-px bg-edge/50 max-md:hidden" />
          <span aria-hidden className="absolute top-2 left-[10.75rem] size-2.5 -translate-x-1/2 rounded-full bg-obsidian max-md:hidden" />
          <div className="min-w-0 space-y-4">{events.filter((e) => e.eventDate === day).sort((a, b) => a.startTime.localeCompare(b.startTime)).map((e) => <EventRow key={e.id} event={e} registered={mine.has(e.id)} />)}</div>
        </li>
      ))}
    </ol>
  );
}

/** Announcements that need no account, in full, because opening one on its own page would. */
function PublicNews({ list }: { list: PublicAnnouncement[] }) {
  return (
    <ul className="-my-4">
      {list.map((a) => (
        <li key={a.id} className="border-b border-line py-4 last:border-0">
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="font-semibold [overflow-wrap:anywhere]">{a.title}</span><PriorityBadge priority={a.priority} /></p>
          <p className="text-sm text-muted">{words(a.category)} · <time dateTime={a.publishedAt}>{formatDateTime(a.publishedAt)}</time></p>
          <Prose className="mt-2">{a.content}</Prose>
        </li>
      ))}
    </ul>
  );
}

function Welcome() {
  return (
    <section className="relative mb-9 overflow-hidden rounded-card bg-obsidian px-6 py-10 text-white sm:px-10 sm:py-14">
      <FilledPrint value={1} className="absolute top-1/2 -right-16 h-[190%] w-auto -translate-y-1/2 opacity-30 max-sm:opacity-20" />
      <div className="relative">
        <h1 className="display max-w-[12ch] text-[clamp(2.4rem,6vw,4.75rem)]">See what&apos;s on at DSCS.</h1>
        <p className="mt-5 max-w-[46ch] text-lg text-silver">CTFs, workshops and talks by the Department Society of Cyber Security at VIT Chennai. Already registered? Log in for your ticket and updates.</p>
        <ButtonLink href="/portal/login" variant="inverse" size="lg" className="mt-8">Log in</ButtonLink>
      </div>
    </section>
  );
}

const views = [["upcoming", "Upcoming"], ["past", "Past"]] as const;

export function EventsScreen() {
  const viewer = useViewer();
  const query = usePublicEvents();
  const mine = useMyEvents(Boolean(viewer)).data;
  const [view, setView] = useState<(typeof views)[number][0]>("upcoming");
  const [search, setSearch] = useState("");
  const registered = new Set(mine?.filter((item) => item.registration.registrationStatus !== "CANCELLED").map((item) => item.event.id));
  return (
    <>
      {viewer ? <PageHeader title="All events" lead="Everything the society has coming up, and what it has done." /> : <Welcome />}
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div role="group" aria-label="Which events" className="flex gap-1 rounded-full bg-white p-1">
          {views.map(([id, label]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)} className="min-h-10 rounded-full px-5 transition-colors hover:bg-wash aria-pressed:bg-obsidian aria-pressed:font-medium aria-pressed:text-white">{label}</button>)}
        </div>
        <SearchInput label="Find an event" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full sm:w-72" />
      </div>
      <Loaded query={query}>
        {({ events, announcements }) => {
          const inView = events.filter((e) => isPast(e) === (view === "past"));
          const wanted = search.trim().toLowerCase();
          const shown = inView.filter((e) => `${e.name} ${e.venue} ${e.organisingTeam ?? ""}`.toLowerCase().includes(wanted));
          if (view === "past") shown.reverse();
          return (
            <>
              {shown.length ? <Days events={shown} mine={registered} />
              : <Card>{inView.length ? <Empty className="m-0" title="No events match.">Try another name or venue.</Empty>
                : view === "past" ? <Empty className="m-0" title="No past events yet." />
                : <Empty className="m-0" title="Nothing is coming up right now.">New events appear here as soon as the organisers publish them.</Empty>}</Card>}
              {view === "upcoming" && announcements.length > 0 && <Card title="From the society" className="mt-10"><PublicNews list={announcements} /></Card>}
            </>
          );
        }}
      </Loaded>
    </>
  );
}

export function PaymentFacts({ event, amount }: { event: PortalEvent; amount: number }) {
  return (
    <>
      <Facts items={[
        ["Amount", <strong key="a" className="font-semibold">{formatMoney(amount)}</strong>],
        event.paymentMethod !== null && ["Method", event.paymentMethod],
        event.paymentUpiId !== null && ["UPI ID", <code key="u" className="font-mono text-[0.95em] select-all">{event.paymentUpiId}</code>],
        event.paymentDeadline !== null && ["Pay by", formatDateTime(event.paymentDeadline)],
      ]} />
      {event.paymentInstructions && <Prose className="mt-5">{event.paymentInstructions}</Prose>}
      {!event.paymentUpiId && !event.paymentInstructions && !event.paymentMethod && <p className="mt-5 text-muted">The organisers haven&apos;t said how to pay yet. Check back, or ask them.</p>}
    </>
  );
}

function Fact({ icon, title, children }: { icon: ReactNode; title: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-4">
      <span className="grid size-12 shrink-0 place-items-center rounded-field bg-white">{icon}</span>
      <div className="min-w-0 [overflow-wrap:anywhere]"><p className="font-semibold">{title}</p>{children && <p className="text-muted">{children}</p>}</div>
    </div>
  );
}
export function WhenAndWhere({ event }: { event: Pick<PublicEvent, "eventDate" | "endDate" | "startTime" | "endTime" | "venue"> }) {
  return (
    <div className="space-y-4">
      <Fact icon={<CalendarDays size={22} strokeWidth={1.8} aria-hidden />} title={`${formatWeekday(event.eventDate)}, ${eventDates(event)}`}>{eventTimes(event)}</Fact>
      <Fact icon={<MapPin size={22} strokeWidth={1.8} aria-hidden />} title={event.venue} />
    </div>
  );
}

/** What someone can do about this event: open their own page of it, or find out how to get one. */
function Taking({ event }: { event: PublicEvent }) {
  const viewer = useViewer();
  const mine = useMyEvents(Boolean(viewer)).data?.find((item) => item.event.id === event.id);
  if (mine) {
    return (
      <section className="rounded-card bg-obsidian p-6 text-white">
        <p className="text-lg font-semibold">{mine.registration.registrationStatus === "CANCELLED" ? "Your registration was cancelled" : "You're registered"}</p>
        <p className="mt-1 text-silver">Registration number {mine.registration.registrationNumber}</p>
        <ButtonLink href={`/portal/my-events/${event.id}`} variant="inverse" className="mt-5">Open my event<ChevronRight size={18} aria-hidden /></ButtonLink>
      </section>
    );
  }
  if (isPast(event) || event.currentStatus === "CANCELLED") return null;
  return (
    <Card title="Registration">
      <p className="-mt-2">Registration is on VIT&apos;s official site, not here.{event.registrationState === "OPEN" && event.registrationClosesAt && <> It closes on {formatDateTime(event.registrationClosesAt)}.</>}</p>
      {viewer ? <p className="mt-3 text-muted">Your account has no registration for this event. If you did register, ask the organisers.</p>
      : <><p className="mt-3 text-muted">Already registered? The organisers email you a login. Your ticket, schedule and updates are behind it.</p>
        <ButtonLink href={`/portal/login?next=${encodeURIComponent(`/portal/my-events/${event.id}`)}`} className="mt-5">Log in</ButtonLink></>}
    </Card>
  );
}

function EventPage({ event, milestones, schedule, rules, resources, announcements }: PublicEventPage) {
  const texts = [["About", event.description], ["Objectives", event.objectives], ["Format", event.eventFormat], ["Who can take part", event.eligibility]] as const;
  return (
    <div className="grid items-start gap-x-10 gap-y-7 lg:grid-cols-[21rem_1fr]">
      <aside className="min-w-0 lg:sticky lg:top-24">
        <Cover event={event} className="aspect-square w-full rounded-card max-lg:aspect-[2/1]" />
        <div className="space-y-6 pt-6 max-lg:hidden"><Aside event={event} /></div>
      </aside>
      <div className="min-w-0">
        <PortalStatus status={event.currentStatus} />
        <h1 className="display mt-4 text-[clamp(2.1rem,4.6vw,3.75rem)] [overflow-wrap:anywhere]">{event.name}</h1>
        <div className="mt-7"><WhenAndWhere event={event} /></div>
        <div className="mt-8 space-y-4">
          <Taking event={event} />
          {announcements.length > 0 && <Card title="Announcements"><PublicNews list={announcements} /></Card>}
          {texts.map(([title, text]) => text && <Card key={title} title={title}><Prose className="-mt-2">{text}</Prose></Card>)}
          {schedule.length > 0 && <Card title="Schedule"><ScheduleList entries={schedule} titleClass="font-semibold" /></Card>}
          {milestones.length > 0 && <Card title="Timeline"><Timeline milestones={milestones} /></Card>}
          {rules.length > 0 && <Card title="Rules"><div className="-my-3"><Rules rules={rules} /></div></Card>}
          {resources.length > 0 && <Card title="Resources"><div className="-my-3"><Resources resources={resources} /></div></Card>}
          <Card className="lg:hidden"><div className="space-y-6"><Aside event={event} /></div></Card>
        </div>
      </div>
    </div>
  );
}
function Aside({ event }: { event: PublicEvent }) {
  const part = "border-b border-line pb-1.5 text-sm font-medium text-muted";
  return (
    <>
      {event.organisingTeam && <section><h2 className={part}>Organised by</h2><Prose className="mt-2.5">{event.organisingTeam}</Prose></section>}
      <section>
        <h2 className={part}>Taking part</h2>
        <p className="mt-2.5">{teamWords(event)}</p>
        {event.registrationFee > 0 && <p>Fee {formatMoney(event.registrationFee)}</p>}
      </section>
      {event.links.length > 0 && <section><h2 className={part}>Links</h2><ul className="mt-2.5 space-y-2">{event.links.map((link) => <li key={link.url}><a href={link.url} target="_blank" rel="noreferrer noopener" className="link">{link.label}</a></li>)}</ul></section>}
    </>
  );
}

export function EventScreen({ eventId }: { eventId: string }) {
  const query = usePublicEvent(eventId);
  return (
    <>
      <p className="mb-5"><Link href="/" className="link text-sm">All events</Link></p>
      <Loaded query={query}>{(page) => <EventPage {...page} />}</Loaded>
    </>
  );
}
