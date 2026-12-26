"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useDashboard, useMyEvents } from "@/lib/hooks/portal";
import { formatDateTime } from "@/lib/utils/format";
import type { MyEvent, Profile } from "@/types/portal";
import { StatStrip } from "../ops/dashboard/StatCard";
import { ButtonLink } from "../ops/ui/Button";
import { Card, PageHeader } from "../ops/ui/Card";
import { Empty, Loaded } from "../ops/ui/States";
import { eventDates, eventTimes, AnnouncementRow, Progress } from "./parts";
import { needsPayment, PaymentBadge, PortalStatus, RegistrationBadge } from "./labels";
import { useProfile } from "./PortalShell";

export function MyEventCard({ item }: { item: MyEvent }) {
  const { event, registration, receipt, progress } = item;
  return (
    <li className="flex flex-col rounded-card bg-white p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h3 className="text-xl leading-snug font-semibold">{event.name}</h3>
        <PortalStatus status={event.currentStatus} />
      </div>
      <p className="mt-2">{eventDates(event)}, {eventTimes(event)}</p>
      <p className="text-muted">{event.venue}</p>
      <p className="mt-4 text-sm text-muted">Registration number</p>
      <p className="figure text-xl">{registration.registrationNumber}</p>
      <div className="mt-4 mb-6 flex flex-wrap gap-2">
        <RegistrationBadge status={registration.registrationStatus} />
        {registration.registrationStatus !== "CANCELLED" && <PaymentBadge registration={registration} hasReceipt={Boolean(receipt)} />}
      </div>
      <div className="mt-auto">
        <Progress {...progress} />
        <div className="mt-5 flex flex-wrap gap-3">
          {needsPayment(item) && <ButtonLink size="sm" href={`/portal/events/${event.id}/payment`}>{registration.paymentStatus === "REJECTED" ? "Send a new receipt" : "Send payment receipt"}</ButtonLink>}
          <ButtonLink size="sm" variant="secondary" href={`/portal/my-events/${event.id}`}>View event</ButtonLink>
        </div>
      </div>
    </li>
  );
}
const grid = "grid gap-4 md:grid-cols-2";
const none = <Empty title="You haven't registered for an event yet." action={<ButtonLink href="/portal/events" size="sm">Find an event</ButtonLink>} />;

export function MyEventsScreen() {
  const query = useMyEvents();
  return (
    <>
      <PageHeader title="My events" lead="Everything you have registered for." />
      {query.data?.length ? <ul className={grid}>{query.data.map((item) => <MyEventCard key={item.registration.id} item={item} />)}</ul> : <Card><Loaded query={query}>{() => none}</Loaded></Card>}
    </>
  );
}

const asked = [["phone", "phone number"], ["college", "college"], ["department", "department"], ["year", "year of study"], ["studentNumber", "student number"]] as const;
/** What is left to fill in, and how much is done, counting the name that every account has. */
export function completeness(me: Profile) {
  const missing = asked.filter(([key]) => !me[key]).map(([, label]) => label);
  return { missing, share: Math.round(((asked.length + 1 - missing.length) / (asked.length + 1)) * 100) };
}

export function DashboardScreen() {
  const me = useProfile();
  const query = useDashboard();
  const { missing, share } = completeness(me);
  return (
    <>
      <PageHeader title={`Hello, ${me.name.split(" ")[0]}`} lead={missing.length ? <>Your profile is {share}% complete. <Link href="/portal/profile" className="link">Add your {missing.join(", ").replace(/, ([^,]*)$/, " and $1")}</Link></> : "Your profile is complete."}>
        <ButtonLink href="/portal/events">Find an event</ButtonLink>
      </PageHeader>
      <Loaded query={query}>
        {({ events, announcements, upcoming }) => {
          const active = events.filter((e) => e.registration.registrationStatus !== "CANCELLED");
          const todo = active.filter(needsPayment);
          const waiting = active.filter((e) => e.registration.paymentStatus === "PENDING" && e.receipt).length;
          const rejected = active.filter((e) => e.registration.paymentStatus === "REJECTED").length;
          const current = active.filter((e) => !["COMPLETED", "CANCELLED"].includes(e.event.currentStatus));
          return (
            <div className="space-y-4">
              {todo.map(({ event, registration }) => (
                <Link key={event.id} href={`/portal/events/${event.id}/payment`} className="flex items-center justify-between gap-5 rounded-card bg-obsidian px-6 py-5 text-white">
                  <span>
                    <span className="block text-lg font-semibold">{registration.paymentStatus === "REJECTED" ? `Your receipt for ${event.name} wasn't accepted` : `${event.name} is waiting for your payment receipt`}</span>
                    <span className="block text-silver">{registration.paymentStatus === "REJECTED" ? "See why, and send a new one." : `Your place is confirmed once it has been checked.${event.paymentDeadline ? ` Send it by ${formatDateTime(event.paymentDeadline)}.` : ""}`}</span>
                  </span>
                  <ChevronRight aria-hidden className="shrink-0" />
                </Link>
              ))}
              <StatStrip stats={[
                { label: "Registered events", value: active.length }, { label: "Confirmed", value: active.filter((e) => e.registration.registrationStatus === "CONFIRMED").length },
                { label: "Payments being checked", value: waiting }, { label: "Payments rejected", value: rejected }, { label: "Upcoming events", value: current.length },
              ]} />
              <section aria-labelledby="mine" className="pt-4">
                <div className="mb-3 flex items-baseline justify-between gap-4"><h2 id="mine" className="text-lg font-semibold">My events</h2>{events.length > 0 && <Link href="/portal/my-events" className="link text-sm">See all</Link>}</div>
                {current.length ? <ul className={grid}>{current.slice(0, 4).map((item) => <MyEventCard key={item.registration.id} item={item} />)}</ul> : <Card>{events.length ? <Empty className="m-0" title="You have no upcoming events." action={<ButtonLink href="/portal/events" size="sm">Find an event</ButtonLink>} /> : none}</Card>}
              </section>
              <div className="grid items-start gap-4 lg:grid-cols-[1.4fr_1fr]">
                <Card title="Latest announcements" flush action={<Link href="/portal/announcements" className="link text-sm">See all</Link>}>
                  {announcements.length ? <ul>{announcements.map((a) => <AnnouncementRow key={a.id} announcement={a} />)}</ul> : <Empty title="Nothing has been announced yet." />}
                </Card>
                <Card title="Coming up">
                  {upcoming.length ? (
                    <ol className="-my-3">
                      {upcoming.map((u) => (
                        <li key={u.id} className="border-b border-line py-3 last:border-0">
                          <Link href={u.kind === "SESSION" ? `/portal/schedule/${u.eventId}` : u.kind === "DEADLINE" ? `/portal/events/${u.eventId}/payment` : `/portal/my-events/${u.eventId}`} className="block hover:underline">
                            <span className="block font-medium">{u.title}</span>
                            <span className="block text-sm text-muted">{formatDateTime(u.at)} · {u.eventName}</span>
                          </Link>
                        </li>
                      ))}
                    </ol>
                  ) : <Empty className="m-0" title="No dates yet.">Deadlines and sessions of your events appear here.</Empty>}
                </Card>
              </div>
            </div>
          );
        }}
      </Loaded>
    </>
  );
}
