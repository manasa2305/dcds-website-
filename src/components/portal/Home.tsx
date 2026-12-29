"use client";

import { Bell, CalendarDays, ChevronRight, Megaphone, Ticket as TicketIcon, UserRound } from "lucide-react";
import Link from "next/link";
import { portalApi } from "@/lib/api/portal";
import { useDashboard, useMyEvents, useNotifications, useSend } from "@/lib/hooks/portal";
import { formatDateTime, formatWeekday } from "@/lib/utils/format";
import type { MyEvent } from "@/types/portal";
import { StatStrip } from "../ops/dashboard/StatCard";
import { Badge } from "../ops/ui/Badge";
import { ButtonLink } from "../ops/ui/Button";
import { Card, PageHeader } from "../ops/ui/Card";
import { Empty, Loaded } from "../ops/ui/States";
import { Cover } from "./Events";
import { needsPayment, PaymentBadge, PortalStatus, RegistrationBadge, ticketState } from "./labels";
import { NotificationRow } from "./Messages";
import { eventDates, eventTimes, AnnouncementRow, Progress } from "./parts";
import { useProfile } from "./PortalShell";
import { Rings } from "./Rings";
import { ByteBeside } from "./ByteBeside";
import { Slot } from "./stage/Slot";
import type { SlotConfig } from "./stage/stage";

const over = ({ event }: MyEvent) => ["COMPLETED", "CANCELLED"].includes(event.currentStatus);
/** What is next comes first, then what is over, the latest first. */
const inOrder = (items: MyEvent[]) => [...items].sort((a, b) => Number(over(a)) - Number(over(b)) || (over(a) ? -1 : 1) * a.event.eventDate.localeCompare(b.event.eventDate));

export function MyEventCard({ item }: { item: MyEvent }) {
  const { event, registration, receipt, progress } = item;
  const [tone, ticket] = ticketState(item);
  const pay = needsPayment(item);
  return (
    <li className="relative flex flex-col overflow-hidden rounded-card bg-white transition-shadow hover:shadow-[0_0_0_2.5px_var(--color-obsidian)]">
      <Cover event={event} className="aspect-[5/2] w-full" />
      <div className="flex flex-1 flex-col p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h3 className="display text-[1.45rem] leading-[1.1]! [overflow-wrap:anywhere]"><Link href={`/portal/my-events/${event.id}`} className="after:absolute after:inset-0 after:rounded-card">{event.name}</Link></h3>
          <PortalStatus status={event.currentStatus} />
        </div>
        <p className="mt-3">{eventDates(event)}, {eventTimes(event)}</p>
        <p className="text-muted">{event.venue}</p>
        <p className="mt-1 text-muted">Registration number {registration.registrationNumber}</p>
        <div className="mt-4 mb-6 flex flex-wrap gap-2">
          <RegistrationBadge status={registration.registrationStatus} />
          {registration.registrationStatus !== "CANCELLED" && <><PaymentBadge registration={registration} hasReceipt={Boolean(receipt)} />{!pay && <Badge tone={tone}>{ticket}</Badge>}</>}
        </div>
        <div className="mt-auto">
          <Progress {...progress} />
          {(pay || (registration.ticketReady && !over(item))) && (
            <div className="relative mt-5 flex w-fit flex-wrap gap-3">
              {pay ? <ButtonLink size="sm" href={`/portal/events/${event.id}/payment`}>{registration.paymentStatus === "REJECTED" ? "Send a new receipt" : "Send payment receipt"}</ButtonLink>
              : <ButtonLink size="sm" href={`/portal/my-events/${event.id}#ticket`}><TicketIcon size={16} aria-hidden />Open ticket</ButtonLink>}
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
const grid = "grid gap-4 md:grid-cols-2";
const none = <ByteBeside pose="think"><Empty className="m-0" title="No registrations are linked to your account." action={<ButtonLink href="/" size="sm">See all events</ButtonLink>}>If you registered on VIT&apos;s site and an event is missing here, ask the organisers.</Empty></ByteBeside>;

export function MyEventsScreen() {
  const query = useMyEvents();
  return (
    <>
      <PageHeader title="My events" lead="The events you're registered for. Open one for its ticket, schedule, rules and updates." />
      {query.data?.length ? <ul className={grid}>{inOrder(query.data).map((item) => <MyEventCard key={item.registration.id} item={item} />)}</ul> : <Card><Loaded query={query}>{() => none}</Loaded></Card>}
    </>
  );
}

const beside: SlotConfig = { form: "orbit", tone: "dark", flow: 0.6, ridge: { scale: 1.04, z: -1.4, tilt: 0.2, roll: 0.14 }, byte: { scale: 0.98, y: -0.02, turn: -0.3, pose: "present" } };

/** The next event, with what matters most about it first. */
function NextEvent({ item }: { item: MyEvent }) {
  const { event, registration } = item;
  return (
    <section aria-label="Your next event" className="slab relative grid md:grid-cols-[1fr_22rem]">
      {!event.bannerUrl && <div aria-hidden className="absolute inset-0 overflow-hidden rounded-card md:hidden"><Rings className="top-0 -right-60 w-[34rem] opacity-45" /></div>}
      <div className="relative z-[2] flex min-w-0 flex-col items-start p-6 sm:p-9 lg:p-11">
        <p className="text-silver">{event.currentStatus === "LIVE" ? "Happening now" : "Your next event"}</p>
        <h2 className="display mt-3 text-[clamp(2rem,4.6vw,3.9rem)] [overflow-wrap:anywhere]">{event.name}</h2>
        <p className="mt-4">{formatWeekday(event.eventDate)}, {eventDates(event)}, {eventTimes(event)}</p>
        <p className="text-silver">{event.venue}</p>
        <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-4 md:mt-auto md:pt-7">
          <ButtonLink variant="inverse" href={`/portal/my-events/${event.id}${registration.ticketReady ? "#ticket" : ""}`}>{registration.ticketReady ? <><TicketIcon size={18} aria-hidden />Open ticket</> : "Open event"}</ButtonLink>
          <Link href={`/portal/schedule/${event.id}`} className="link">Schedule</Link>
        </div>
      </div>
      {event.bannerUrl ? <Cover event={event} className="min-h-44 rounded-t-card max-md:order-first md:rounded-l-none md:rounded-r-card" /> : (
        // Byte stands up out of the panel, over its top edge.
        <div className="relative min-h-80 max-md:hidden"><Slot config={beside} className="absolute inset-x-2 -top-14 -bottom-1" /></div>
      )}
    </section>
  );
}

const quick = [
  ["/portal/my-events", "My events", TicketIcon], ["/", "All events", CalendarDays], ["/portal/announcements", "Announcements", Megaphone], ["/portal/notifications", "Notifications", Bell], ["/portal/profile", "Profile", UserRound],
] as const;

function Unread() {
  const query = useNotifications();
  const read = useSend((id: string) => portalApi.readNotification(id));
  return (
    <Card title="Notifications" flush action={<Link href="/portal/notifications" className="link text-sm">See all</Link>}>
      <Loaded query={query} rows={3}>
        {({ notifications }) => {
          const shown = notifications.filter((n) => !n.isRead).slice(0, 4);
          return shown.length ? <ul>{shown.map((n) => <NotificationRow key={n.id} n={n} onRead={() => read.mutate(n.id)} />)}</ul> : <Empty title="You're up to date." />;
        }}
      </Loaded>
    </Card>
  );
}

export function DashboardScreen() {
  const me = useProfile();
  const query = useDashboard();
  return (
    <>
      <div className="[&_h1]:text-[clamp(2.4rem,5.4vw,4.2rem)]!"><PageHeader title={`Welcome, ${me.name.split(" ")[0]}`} lead="Your events, tickets and what's new." /></div>
      <Loaded query={query}>
        {({ events, announcements, upcoming }) => {
          const active = events.filter((e) => e.registration.registrationStatus !== "CANCELLED");
          const current = inOrder(active.filter((e) => !over(e)));
          const todo = current.filter(needsPayment);
          const next = current.find((e) => e.event.currentStatus === "LIVE") ?? current[0];
          return (
            <div className="space-y-5">
              {todo.map(({ event, registration }) => (
                <Link key={event.id} href={`/portal/events/${event.id}/payment`} className="flex items-center justify-between gap-5 rounded-card bg-white px-6 py-5 shadow-[inset_0_0_0_3px_var(--color-obsidian)] transition-colors hover:bg-obsidian hover:text-white">
                  <span>
                    <span className="block text-lg font-semibold">{registration.paymentStatus === "REJECTED" ? `Your receipt for ${event.name} wasn't accepted` : `${event.name} is waiting for your payment receipt`}</span>
                    <span className="block">{registration.paymentStatus === "REJECTED" ? "See why, and send a new one." : `Your ticket is ready once it has been checked.${event.paymentDeadline ? ` Send it by ${formatDateTime(event.paymentDeadline)}.` : ""}`}</span>
                  </span>
                  <ChevronRight aria-hidden className="shrink-0" />
                </Link>
              ))}
              {next && <div className={next.event.bannerUrl ? undefined : "md:pt-9"}><NextEvent item={next} /></div>}
              <nav aria-label="Quick links">
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {quick.map(([href, label, Icon]) => <li key={href} className="max-sm:last:col-span-2"><Link href={href} className="flex min-h-24 flex-col justify-between gap-3 rounded-card bg-white p-4 font-semibold transition-colors hover:bg-obsidian hover:text-white sm:p-5"><Icon size={22} strokeWidth={1.8} aria-hidden className="shrink-0" />{label}</Link></li>)}
                </ul>
              </nav>
              <StatStrip stats={[
                { label: "Registered events", value: active.length }, { label: "Upcoming events", value: current.length }, { label: "Tickets ready", value: current.filter((e) => e.registration.ticketReady).length },
                { label: "Payments pending verification", value: active.filter((e) => e.registration.paymentStatus === "PENDING" && e.receipt).length },
              ]} />
              <div className="grid items-start gap-4 lg:grid-cols-[1.4fr_1fr]">
                <div className="min-w-0 space-y-4">
                  <Unread />
                  <Card title="Latest announcements" flush action={<Link href="/portal/announcements" className="link text-sm">See all</Link>}>
                    {announcements.length ? <ul>{announcements.map((a) => <AnnouncementRow key={a.id} announcement={a} />)}</ul> : <Empty title="Nothing has been announced yet." />}
                  </Card>
                </div>
                <Card title="Coming up">
                  {upcoming.length ? (
                    <ol className="-my-3">
                      {upcoming.map((u) => (
                        <li key={u.id} className="border-b border-line py-3 last:border-0">
                          <Link href={u.kind === "SESSION" ? `/portal/schedule/${u.eventId}` : u.kind === "DEADLINE" ? `/portal/events/${u.eventId}/payment` : `/portal/my-events/${u.eventId}#timeline`} className="block hover:underline">
                            <span className="block font-medium">{u.title}</span>
                            <span className="block text-sm text-muted">{formatDateTime(u.at)} · {u.eventName}</span>
                          </Link>
                        </li>
                      ))}
                    </ol>
                  ) : <Empty className="m-0" title="No dates yet.">Deadlines, milestones and sessions of your events appear here.</Empty>}
                </Card>
              </div>
              <section aria-labelledby="mine" className="pt-7">
                <div className="mb-4 flex items-baseline justify-between gap-4"><h2 id="mine" className="display text-[1.7rem]">My events</h2>{events.length > 0 && <Link href="/portal/my-events" className="link text-sm">See all</Link>}</div>
                {current.length ? <ul className={grid}>{current.slice(0, 4).map((item) => <MyEventCard key={item.registration.id} item={item} />)}</ul> : <Card>{events.length ? <Empty className="m-0" title="You have no upcoming events." action={<ButtonLink href="/portal/my-events" size="sm">See my past events</ButtonLink>} /> : none}</Card>}
              </section>
            </div>
          );
        }}
      </Loaded>
    </>
  );
}
