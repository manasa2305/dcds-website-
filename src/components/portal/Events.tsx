"use client";

import { useState } from "react";
import Link from "next/link";
import { useMilestones, useMyEvents, usePortalEvent, usePortalEvents, useRegistration, useResources, useRules } from "@/lib/hooks/portal";
import { today, formatDateTime, formatMoney } from "@/lib/utils/format";
import type { PortalEvent } from "@/types/portal";
import { ButtonLink } from "../ops/ui/Button";
import { Card, PageHeader } from "../ops/ui/Card";
import { SearchInput } from "../ops/ui/Input";
import { Empty, Loaded } from "../ops/ui/States";
import { Badge } from "../ops/ui/Badge";
import { eventDates, eventTimes, Facts, Prose, Resources, Rules, Timeline } from "./parts";
import { PortalStatus, registrationWords } from "./labels";

/** Organisers give any address on the web, so Next's image service, which needs a list of sites, can't be used. */
export function Banner({ event, className }: { event: PortalEvent; className: string }) {
  if (!event.bannerUrl) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={event.bannerUrl} alt="" referrerPolicy="no-referrer" loading="lazy" className={className} onError={(e) => (e.currentTarget.hidden = true)} />;
}
export const feeOf = (event: PortalEvent) => (event.registrationFee ? formatMoney(event.registrationFee) : "Free");

const over = (e: PortalEvent) => e.currentStatus === "COMPLETED" || e.currentStatus === "CANCELLED";
const ongoing = (e: PortalEvent) => !over(e) && (["LIVE", "PAUSED"].includes(e.currentStatus) || (e.eventDate <= today() && (e.endDate ?? e.eventDate) >= today()));
const filters = {
  All: () => true,
  Upcoming: (e) => !over(e) && !ongoing(e) && e.eventDate >= today(),
  Ongoing: ongoing,
  Completed: (e) => e.currentStatus === "COMPLETED",
  "Registration open": (e) => e.registrationState === "OPEN",
  "Registration closed": (e) => e.registrationState !== "OPEN",
} satisfies Record<string, (e: PortalEvent) => boolean>;
type Filter = keyof typeof filters;

export function EventsScreen() {
  const events = usePortalEvents();
  const mine = useMyEvents();
  const [filter, setFilter] = useState<Filter>("All");
  const [search, setSearch] = useState("");
  const registered = new Set(mine.data?.map((item) => item.event.id));
  return (
    <>
      <PageHeader title="Events" lead="What the society has coming up, and what it has done." />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
          {(Object.keys(filters) as Filter[]).map((name) => (
            <button key={name} type="button" aria-pressed={filter === name} onClick={() => setFilter(name)} className="min-h-10 rounded-full bg-white px-4 text-sm transition-colors hover:bg-wash aria-pressed:bg-obsidian aria-pressed:font-medium aria-pressed:text-white">{name}</button>
          ))}
        </div>
        <SearchInput label="Find an event" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full sm:ml-auto sm:w-64" />
      </div>
      <Loaded query={events}>
        {(all) => {
          const shown = all.filter(filters[filter]).filter((e) => `${e.name} ${e.venue}`.toLowerCase().includes(search.trim().toLowerCase())).sort((a, b) => Number(over(a)) - Number(over(b)) || (over(a) ? b.eventDate.localeCompare(a.eventDate) : a.eventDate.localeCompare(b.eventDate)));
          if (!shown.length) return <Card><Empty title={all.length ? "No events match." : "There are no events yet."}>{all.length ? "Try another filter." : "New events appear here as soon as the organisers publish them."}</Empty></Card>;
          return (
            <ul className="grid gap-4 md:grid-cols-2">
              {shown.map((event) => (
                <li key={event.id} className="relative flex flex-col overflow-hidden rounded-card bg-white transition-shadow hover:shadow-[0_0_0_1.5px_var(--color-obsidian)]">
                  <Banner event={event} className="aspect-[5/2] w-full bg-wash object-cover" />
                  <div className="flex flex-1 flex-col p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <h2 className="text-xl leading-snug font-semibold"><Link href={`/portal/events/${event.id}`} className="after:absolute after:inset-0 after:rounded-card">{event.name}</Link></h2>
                      <PortalStatus status={event.currentStatus} />
                    </div>
                    <p className="mt-2">{eventDates(event)}</p>
                    <p className="text-muted">{event.venue}</p>
                    {event.description && <p className="mt-3 line-clamp-3 [overflow-wrap:anywhere]">{event.description}</p>}
                    <div className="mt-auto flex flex-wrap items-end justify-between gap-4 pt-6">
                      <p className="text-sm">
                        <span className="block font-medium">{registrationWords[event.registrationState]}</span>
                        {event.registrationState === "OPEN" && event.registrationClosesAt && <span className="block text-muted">Until {formatDateTime(event.registrationClosesAt)}</span>}
                        {event.registrationState === "NOT_OPEN" && event.registrationOpensAt && <span className="block text-muted">Opens {formatDateTime(event.registrationOpensAt)}</span>}
                      </p>
                      {registered.has(event.id) ? <Badge tone="solid">You&apos;re registered</Badge> : <span className="figure text-lg">{feeOf(event)}</span>}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          );
        }}
      </Loaded>
    </>
  );
}

export const teamWords = (event: PortalEvent) => (event.teamMax === 1 ? "Individual" : event.teamMin === event.teamMax ? `Teams of ${event.teamMax}` : event.teamMin === 1 ? `Alone, or in a team of up to ${event.teamMax}` : `Teams of ${event.teamMin} to ${event.teamMax}`);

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

export function EventScreen({ eventId }: { eventId: string }) {
  const query = usePortalEvent(eventId);
  const registration = useRegistration(eventId);
  const milestones = useMilestones(eventId).data?.milestones;
  const rules = useRules(eventId).data;
  const resources = useResources(eventId).data;
  return (
    <Loaded query={query}>
      {(event) => {
        const mine = registration.data;
        const action = mine === undefined ? null
          : mine ? <ButtonLink href={`/portal/my-events/${event.id}`}>Open my registration</ButtonLink>
          : event.registrationState === "OPEN" ? <ButtonLink href={`/portal/events/${event.id}/register`} size="lg">Register</ButtonLink> : null;
        // The status can already say it.
        const said = event.currentStatus === `REGISTRATION_${event.registrationState}`;
        const texts = [["About", event.description], ["Objectives", event.objectives], ["Format", event.eventFormat], ["Who can take part", event.eligibility], ["Organising team", event.organisingTeam]] as const;
        return (
          <>
            <PageHeader title={event.name} lead={<span className="flex flex-wrap items-center gap-3"><PortalStatus status={event.currentStatus} />{!mine && !said && <span>{registrationWords[event.registrationState]}</span>}</span>}>{action}</PageHeader>
            <Banner event={event} className="mb-4 aspect-[3/1] w-full rounded-card bg-wash object-cover" />
            <div className="grid items-start gap-4 lg:grid-cols-[1fr_22rem]">
              <div className="min-w-0 space-y-4 max-lg:order-2">
                {texts.map(([title, text]) => text && <Card key={title} title={title}><Prose className="-mt-2">{text}</Prose></Card>)}
                {milestones && milestones.length > 0 && <Card title="Timeline"><Timeline milestones={milestones} /></Card>}
                {rules && rules.length > 0 && <Card title="Rules"><Rules rules={rules} /></Card>}
              </div>
              <div className="min-w-0 space-y-4">
                <Card title="Details">
                  <Facts items={[
                    ["Date", eventDates(event)], ["Time", eventTimes(event)], ["Venue", event.venue], ["Taking part", teamWords(event)], ["Fee", feeOf(event)],
                    event.registrationClosesAt !== null && ["Register by", formatDateTime(event.registrationClosesAt)],
                  ]} />
                  {!mine && event.registrationState === "OPEN" && <ButtonLink href={`/portal/events/${event.id}/register`} className="mt-6 w-full">Register</ButtonLink>}
                </Card>
                {event.registrationFee > 0 && !mine && <Card title="Payment" note="After registering, you send a receipt here."><PaymentFacts event={event} amount={event.registrationFee} /></Card>}
                {event.links.length > 0 && <Card title="Links"><ul className="space-y-2.5">{event.links.map((link) => <li key={link.url}><a href={link.url} target="_blank" rel="noreferrer noopener" className="link">{link.label}</a></li>)}</ul></Card>}
                {resources && resources.length > 0 && <Card title="Resources"><div className="-my-3"><Resources resources={resources} /></div></Card>}
              </div>
            </div>
          </>
        );
      }}
    </Loaded>
  );
}
