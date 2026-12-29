"use client";

import { CalendarDays, ChevronRight, MapPin, Ticket as TicketIcon, Users } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { useMyEvents, usePublicEvent, usePublicEvents } from "@/lib/hooks/portal";
import { cx } from "@/lib/utils/cx";
import { formatDateTime, formatClock, formatDayMonth, formatMoney, formatWeekday, today } from "@/lib/utils/format";
import type { PortalEvent, PublicAnnouncement, PublicEvent, PublicEventPage } from "@/types/portal";
import { Mark } from "../ops/brand/Mark";
import { Badge } from "../ops/ui/Badge";
import { ButtonLink } from "../ops/ui/Button";
import { Card, PageHeader } from "../ops/ui/Card";
import { SearchInput } from "../ops/ui/Input";
import { Empty, Loaded } from "../ops/ui/States";
import { eventDates, eventTimes, Facts, Prose, Resources, Rules, ScheduleList, Timeline } from "./parts";
import { PortalStatus, PriorityBadge, words } from "./labels";
import { useViewer } from "./PortalShell";
import { Rings } from "./Rings";
import { MeetByte } from "./stage/MeetByte";
import { Slot } from "./stage/Slot";
import type { SlotConfig } from "./stage/stage";

/**
 * An event's picture, or the society's logo and rings when it has none or it doesn't load. Organisers give any
 * address on the web, so Next's image service, which needs a list of sites, can't be used.
 */
export function Cover({ event, className }: { event: Pick<PublicEvent, "bannerUrl">; className?: string }) {
  return (
    <div className={cx("cover relative overflow-hidden bg-obsidian text-white", className)}>
      <Rings className="top-1/2 left-1/2 aspect-square min-h-[135%] min-w-[135%] -translate-1/2" />
      <span className="absolute top-1/2 left-1/2 grid h-[46%] max-h-52 -translate-1/2 place-items-center rounded-full bg-obsidian p-[4%]"><Mark className="h-full w-auto" /></span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {event.bannerUrl && <img key={event.bannerUrl} src={event.bannerUrl} alt="" referrerPolicy="no-referrer" loading="lazy" className="absolute inset-0 size-full object-cover" onError={(e) => (e.currentTarget.hidden = true)} />}
    </div>
  );
}

/** What the lines of the logo turn into for an event without a picture, as far as its name tells. */
const shapes = [[/ctf|flag/i, "flag"], [/hack/i, "helix"], [/malware|defen[cs]e|security|forensic/i, "shield"], [/talk|career|speaker|panel/i, "signal"]] as const;
const scenes = Object.fromEntries((["flag", "helix", "shield", "signal", "mobius"] as const).map((form) => [form, { form, tone: "dark", flow: 0.8, scrollTurn: 0.6, ridge: { scale: form === "shield" ? 0.86 : 0.78, turn: form === "flag" ? 0.1 : 0, tilt: form === "mobius" ? 0.5 : 0.08, ...((form === "helix" || form === "mobius") && { spin: 0.5 }) } } satisfies SlotConfig])) as Record<string, SlotConfig>;

/** The one large picture on a page about an event: its own, or live 3D on black. */
export function EventArt({ event, className }: { event: Pick<PublicEvent, "bannerUrl" | "name">; className?: string }) {
  if (event.bannerUrl) return <Cover event={event} className={className} />;
  return <div className={cx("bg-obsidian", className)}><Slot config={scenes[shapes.find(([words]) => words.test(event.name))?.[1] ?? "mobius"]} className="size-full" /></div>;
}

export const teamWords = (event: Pick<PublicEvent, "teamMin" | "teamMax">) => (event.teamMax === 1 ? "Individual" : event.teamMin === event.teamMax ? `Teams of ${event.teamMax}` : event.teamMin === 1 ? `Alone, or in a team of up to ${event.teamMax}` : `Teams of ${event.teamMin} to ${event.teamMax}`);

const lastDay = (e: PublicEvent) => e.endDate ?? e.eventDate;
const isPast = (e: PublicEvent) => e.currentStatus === "COMPLETED" || (e.currentStatus !== "LIVE" && lastDay(e) < today());

function EventRow({ event, registered }: { event: PublicEvent; registered: boolean }) {
  return (
    <article className="event-row group relative flex overflow-hidden rounded-card bg-white transition-shadow hover:shadow-[0_0_0_2.5px_var(--color-obsidian)] max-sm:flex-col-reverse">
      <div className="flex min-w-0 flex-1 flex-col p-5 sm:p-7">
        <p className="font-medium">{formatClock(event.startTime)}{event.endDate && event.endDate !== event.eventDate && `, until ${formatDayMonth(event.endDate)}`}</p>
        <h3 className="display mt-2 text-[clamp(1.35rem,2.4vw,1.9rem)] leading-[1.08]! [overflow-wrap:anywhere]"><Link href={`/portal/events/${event.id}`} className="after:absolute after:inset-0 after:rounded-card">{event.name}</Link></h3>
        <p className="mt-3.5 flex items-center gap-2 text-muted"><MapPin size={16} aria-hidden className="shrink-0" />{event.venue}</p>
        {event.teamMax > 1 && <p className="mt-1 flex items-center gap-2 text-muted"><Users size={16} aria-hidden className="shrink-0" />{teamWords(event)}</p>}
        <div className="mt-auto flex flex-wrap gap-2 pt-5">
          {registered && <Badge tone="solid"><TicketIcon size={14} aria-hidden />You&apos;re registered</Badge>}
          <PortalStatus status={event.currentStatus} />
          {event.registrationFee > 0 && <Badge>{formatMoney(event.registrationFee)}</Badge>}
        </div>
      </div>
      <Cover event={event} className="shrink-0 max-sm:aspect-[2/1] sm:w-56 lg:w-64" />
    </article>
  );
}

/** The days down the side, each on a block that stays in view, and what is on that day. */
function Days({ events, mine }: { events: PublicEvent[]; mine: Set<string> }) {
  const days = [...new Set(events.map((e) => e.eventDate))];
  return (
    <ol>
      {days.map((day) => (
        <li key={day} className="grid items-start gap-x-7 gap-y-3 pb-9 last:pb-0 md:grid-cols-[9rem_1fr]">
          <h2 className="slab z-[3] flex items-center gap-x-3 px-4 py-2.5 max-md:justify-self-start md:sticky md:top-24 md:block md:px-5 md:py-5">
            <span className="figure block text-[2rem] md:text-[3.6rem]">{Number(day.slice(8))}{" "}</span>
            <span className="leading-tight md:mt-2 md:block">
              <span className="block font-semibold">{formatDayMonth(day).replace(/\d+\s*/, "")}{day.slice(0, 4) !== today().slice(0, 4) && ` ${day.slice(0, 4)}`}{" "}</span>
              <span className="block text-silver">{day === today() ? "Today" : formatWeekday(day)}</span>
            </span>
          </h2>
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

/** The logo on Byte's hoodie comes loose as the page scrolls, and opens into rings around it. */
const hero: SlotConfig = { form: "orbit", worn: "release", entrance: true, tone: "light", ridge: { scale: 1.16, z: -1.6, tilt: 0.2, roll: 0.12 }, byte: { scale: 0.92, y: -0.03, turn: -0.12 } };

function Welcome() {
  return (
    <section data-zone className="hero mb-10 grid items-center gap-x-4 lg:-mt-12 lg:mb-6 lg:min-h-[min(46rem,88svh)] lg:grid-cols-[1.2fr_1fr]">
      <div className="relative z-[2] min-w-0">
        <h1 className="display text-[clamp(2.6rem,11.6vw,6rem)] whitespace-nowrap lg:text-[clamp(3.6rem,6.9vw,5.7rem)]"><span className="widen block">See what&apos;s </span><span className="widen block">on at DSCS.</span></h1>
        <p className="mt-6 max-w-[42ch] text-lg">CTFs, workshops and talks by the Department Society of Cyber Security at VIT Chennai. Already registered? Log in for your ticket and updates.</p>
      </div>
      <div className="byte-seat relative max-lg:mt-7 max-lg:mb-8">
        <Slot config={hero} className="h-(--tall)" />
        <MeetByte />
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
      <div className="relative z-[2] mb-8 flex flex-wrap items-center justify-between gap-4">
        <div role="group" aria-label="Which events" className="flex gap-1 rounded-full bg-white p-1.5">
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
      <span className="grid size-12 shrink-0 place-items-center rounded-field bg-obsidian text-white">{icon}</span>
      <div className="min-w-0 [overflow-wrap:anywhere]"><p className="text-lg leading-snug font-semibold">{title}</p>{children && <p className="text-muted">{children}</p>}</div>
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
      <section className="slab relative z-[2] overflow-hidden p-6 sm:p-7">
        <Rings className="top-1/2 -right-20 w-80 -translate-y-1/2 opacity-60" />
        <div className="relative">
        <p className="display text-2xl">{mine.registration.registrationStatus === "CANCELLED" ? "Your registration was cancelled" : "You're registered"}</p>
        <p className="mt-2 text-silver">Registration number {mine.registration.registrationNumber}</p>
        <ButtonLink href={`/portal/my-events/${event.id}`} variant="inverse" className="mt-5">Open my event<ChevronRight size={18} aria-hidden /></ButtonLink>
        </div>
      </section>
    );
  }
  if (isPast(event) || event.currentStatus === "CANCELLED") return null;
  return (
    <Card title="Registration">
      <p className="-mt-2">Registration is on VIT&apos;s official site, not here.{event.registrationState === "OPEN" && event.registrationClosesAt && <> It closes on {formatDateTime(event.registrationClosesAt)}.</>}</p>
      {viewer ? <p className="mt-3 text-muted">Your account has no registration for this event. If you did register, ask the organisers.</p>
      : <p className="mt-3 text-muted">Already registered? The organisers email you a login. Your ticket, schedule and updates are behind it.</p>}
    </Card>
  );
}

function EventPage({ event, milestones, schedule, rules, resources, announcements }: PublicEventPage) {
  const texts = [["About", event.description], ["Objectives", event.objectives], ["Format", event.eventFormat], ["Who can take part", event.eligibility]] as const;
  return (
    <div className="grid items-start gap-x-10 gap-y-7 lg:grid-cols-[23rem_1fr]">
      <aside className="min-w-0 lg:sticky lg:top-24">
        <EventArt event={event} className="aspect-square w-full rounded-card max-lg:aspect-[2/1]" />
        <div className="space-y-6 pt-6 max-lg:hidden"><Aside event={event} /></div>
      </aside>
      <div className="min-w-0">
        <PortalStatus status={event.currentStatus} />
        <h1 className="display relative z-[2] mt-4 text-[clamp(2.2rem,5vw,4.25rem)] [overflow-wrap:anywhere]">{event.name}</h1>
        <div className="mt-7"><WhenAndWhere event={event} /></div>
        <div className="mt-8 space-y-4">
          <Taking event={event} />
          {announcements.length > 0 && <Card title="Announcements"><PublicNews list={announcements} /></Card>}
          {texts.some(([, text]) => text) && (
            <Card>
              <div className="space-y-7">{texts.map(([title, text]) => text && <section key={title}><h2 className="text-[1.3rem] leading-snug font-semibold tracking-[-0.01em]">{title}</h2><Prose className="mt-1.5">{text}</Prose></section>)}</div>
            </Card>
          )}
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
  const part = "border-b border-obsidian/20 pb-1.5 text-sm font-medium text-muted";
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
