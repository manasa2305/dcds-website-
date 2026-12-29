"use client";

import type { ReactNode } from "react";
import { useAnnouncements, useMilestones, useMyEvents, usePortalEvent, useResources, useRules, useSchedule } from "@/lib/hooks/portal";
import { formatDateTime, formatMoney } from "@/lib/utils/format";
import type { Announcement, Milestone, MyEvent, Registration, Resource } from "@/types/portal";
import { ButtonLink } from "../ops/ui/Button";
import { Card, PageHeader } from "../ops/ui/Card";
import { Empty, Loaded } from "../ops/ui/States";
import { Cover, EventArt, teamWords, WhenAndWhere } from "./Events";
import { needsPayment, PaymentBadge, PortalStatus, RegistrationBadge } from "./labels";
import { AnnouncementRow, Facts, Progress, Prose, Resources, Rules, ScheduleList, Timeline } from "./parts";
import { Rings } from "./Rings";
import { Ticket } from "./Ticket";

const mates = ({ registrationData: d, teamMates }: Registration) => [...(d.teamMembers ?? []).map((m) => m.name), ...teamMates];

function Entered({ registration }: { registration: Registration }) {
  const d = registration.registrationData;
  return (
    <Facts items={[
      ["Name", registration.fullName], ["Number", registration.registrationNumber], ["Registered", formatDateTime(registration.submittedAt ?? registration.createdAt)],
      registration.checkedInAt !== null && ["Checked in", formatDateTime(registration.checkedInAt)],
      d.college ? ["College", d.college] : null, d.department ? ["Department", d.department] : null, d.year ? ["Year", d.year] : null, d.studentNumber ? ["Student number", d.studentNumber] : null,
      ...(d.answers ?? []).map((a) => [a.label, a.value] as const),
    ]} />
  );
}

function PaymentCard({ item }: { item: MyEvent }) {
  const { event, registration: r, receipt } = item;
  return (
    <Card title="Payment" action={<PaymentBadge registration={r} hasReceipt={Boolean(receipt)} />}>
      {r.paymentStatus === "NOT_REQUIRED" ? <p>There is nothing to pay here for this event.</p> : (
        <>
          <Facts items={[["Amount", formatMoney(r.amountDue)], receipt && ["Receipt sent", formatDateTime(receipt.uploadedAt)], event.paymentDeadline !== null && needsPayment(item) && ["Pay by", formatDateTime(event.paymentDeadline)]]} />
          {r.paymentStatus === "REJECTED" && receipt?.rejectionReason && <p className="mt-4 border-l-2 border-obsidian pl-4 [overflow-wrap:anywhere]"><span className="font-medium">Why it was rejected: </span>{receipt.rejectionReason}</p>}
          <ButtonLink href={`/portal/events/${event.id}/payment`} variant={needsPayment(item) ? "primary" : "secondary"} className="mt-5 w-full">{needsPayment(item) ? (r.paymentStatus === "REJECTED" ? "Send a new receipt" : "Send payment receipt") : "Payment details"}</ButtonLink>
        </>
      )}
    </Card>
  );
}

const contest: Milestone["milestoneType"][] = ["CTF_START", "CHALLENGE_RELEASE", "SUBMISSION_DEADLINE", "RESULTS"];
/** What the organisers have published that is about the contest itself. Nothing is shown for an event without any. */
function contestOf(milestones: Milestone[] = [], resources: Resource[] = [], announcements: Announcement[] = []) {
  const found = {
    times: milestones.filter((m) => contest.includes(m.milestoneType)), places: resources.filter((r) => r.resourceType === "PLATFORM" || r.resourceType === "COMMUNITY"),
    updates: announcements.filter((a) => a.category === "CTF_UPDATE" || a.category === "CHALLENGE_UPDATE"),
  };
  return found.times.length || found.places.length || found.updates.length ? found : undefined;
}

function Section({ id, children }: { id: string; children: ReactNode }) {
  return <div id={id} className="scroll-mt-36">{children}</div>;
}

/** Everything the organisers have released about one event. What they haven't is said to be missing, never made up. */
export function MyEventScreen({ eventId }: { eventId: string }) {
  const mine = useMyEvents();
  const milestones = useMilestones(eventId);
  const schedule = useSchedule(eventId);
  const rules = useRules(eventId);
  const resources = useResources(eventId);
  const announcements = useAnnouncements();
  return (
    <Loaded query={mine}>
      {(all) => {
        const item = all.find((entry) => entry.event.id === eventId);
        if (!item) return <Card><Empty title="You aren't registered for this event." action={<ButtonLink href={`/portal/events/${encodeURIComponent(eventId)}`} size="sm">See the event</ButtonLink>} /></Card>;
        const { event, registration } = item;
        const cancelled = registration.registrationStatus === "CANCELLED";
        const about = announcements.data?.filter((a) => a.eventId === event.id);
        const unread = about?.filter((a) => !a.isRead).length ?? 0;
        const ctf = contestOf(milestones.data?.milestones, resources.data, about);
        const teamed = event.teamMax > 1 || Boolean(registration.registrationData.teamName);
        const people = mates(registration);
        const nav = [
          ["ticket", "Ticket", "lg:hidden"], ["overview", "Overview"], ["announcements", unread ? `Announcements (${unread})` : "Announcements"], ctf && ["ctf", "CTF"], !cancelled && ["schedule", "Schedule"], ["timeline", "Timeline"],
          ["rules", "Rules"], ["resources", "Resources"], teamed && ["team", "Team"], ["payment", "Payment"],
        ].filter((entry) => Array.isArray(entry));
        return (
          <>
            <div className="slab relative mb-4 flex items-center gap-5 overflow-hidden p-4 sm:gap-8 sm:p-7">
              {event.bannerUrl ? <Cover event={event} className="size-24 shrink-0 rounded-[14px] sm:size-40" /> : <><Rings className="top-0 -right-72 w-[38rem] opacity-45 md:hidden" /><EventArt event={event} className="absolute inset-y-0 right-4 w-80 max-md:hidden" /></>}
              <div className="relative z-[2] min-w-0 sm:py-5 md:max-w-[62%]">
                <div className="on-black flex flex-wrap gap-2"><PortalStatus status={event.currentStatus} /><RegistrationBadge status={registration.registrationStatus} /></div>
                <h1 className="display mt-4 text-[clamp(1.7rem,4.6vw,3.9rem)] [overflow-wrap:anywhere]">{event.name}</h1>
              </div>
            </div>
            <nav aria-label="On this page" className="sticky top-[4.75rem] z-10 mb-5 w-fit max-w-full overflow-x-auto rounded-full bg-white p-1.5 [scrollbar-width:none] sm:top-[5.25rem]">
              <ul className="flex gap-1">{nav.map(([id, label, more]) => <li key={id} className={more}><a href={`#${id}`} className="flex min-h-10 items-center rounded-full px-4 text-sm font-medium whitespace-nowrap transition-colors hover:bg-obsidian hover:text-white">{label}</a></li>)}</ul>
            </nav>
            <div className="grid items-start gap-4 lg:grid-cols-[1fr_25rem]">
              <div className="min-w-0 space-y-4 max-lg:order-2">
                <Section id="overview">
                  <section className="rounded-card bg-white p-6">
                    <h2 className="sr-only">Overview</h2>
                    <WhenAndWhere event={event} />
                    {event.description && <Prose className="mt-6">{event.description}</Prose>}
                    <div className="mt-6"><Facts items={[["Taking part", teamWords(event)], event.eventFormat !== null && ["Format", <Prose key="f">{event.eventFormat}</Prose>], event.organisingTeam !== null && ["Organised by", <Prose key="o">{event.organisingTeam}</Prose>]]} /></div>
                    <p className="mt-6"><ButtonLink variant="secondary" size="sm" href={`/portal/events/${event.id}`}>Public page of the event</ButtonLink></p>
                  </section>
                </Section>
                <Section id="announcements">
                  <Card title="Announcements" note={unread ? `${unread} unread` : undefined} flush>
                    {about?.length ? <ul>{about.map((a) => <AnnouncementRow key={a.id} announcement={a} showEvent={false} />)}</ul> : <Loaded query={announcements} rows={3}>{() => <Empty title="Nothing has been announced for this event yet." />}</Loaded>}
                  </Card>
                </Section>
                {ctf && (
                  <Section id="ctf">
                    <Card title="CTF information">
                      <div className="space-y-7">
                        {ctf.times.length > 0 && <section><h3 className="mb-4 font-semibold">Key times</h3><Timeline milestones={ctf.times} /></section>}
                        {ctf.places.length > 0 && <section><h3 className="font-semibold">Platform and community</h3><Resources resources={ctf.places} /></section>}
                        {ctf.updates.length > 0 && <section><h3 className="font-semibold">Updates</h3><ul className="-mx-6 mt-1">{ctf.updates.map((a) => <AnnouncementRow key={a.id} announcement={a} showEvent={false} />)}</ul></section>}
                      </div>
                    </Card>
                  </Section>
                )}
                {!cancelled && (
                  <Section id="schedule">
                    <Card title="Schedule">
                      <Loaded query={schedule} rows={4}>{(entries) => entries.length ? <ScheduleList entries={entries} titleClass="font-semibold" /> : <Empty className="m-0" title="No schedule has been released yet." />}</Loaded>
                    </Card>
                  </Section>
                )}
                <Section id="timeline">
                  <Card title="Timeline and milestones">
                    <Loaded query={milestones} rows={4}>
                      {({ milestones: steps, completed, total }) => steps.length ? <><Progress completed={completed} total={total} /><div className="mt-7"><Timeline milestones={steps} /></div></> : <Empty className="m-0" title="No timeline has been released yet." />}
                    </Loaded>
                  </Card>
                </Section>
                <Section id="rules">
                  <Card title="Rules and guidelines">
                    <Loaded query={rules} rows={3}>{(list) => list.length ? <div className="-my-3"><Rules rules={list} /></div> : <Empty className="m-0" title="No rules have been released yet." />}</Loaded>
                  </Card>
                </Section>
                <Section id="resources">
                  <Card title="Resources">
                    <Loaded query={resources} rows={3}>{(list) => list.length ? <div className="-my-3"><Resources resources={list} /></div> : <Empty className="m-0" title="No resources have been released yet." />}</Loaded>
                  </Card>
                </Section>
              </div>
              <div className="contents min-w-0 space-y-4 lg:block">
                <div className="min-w-0 max-lg:order-1"><Section id="ticket"><Ticket item={item} /></Section></div>
                <div className="min-w-0 space-y-4 max-lg:order-3">
                  <Section id="payment"><PaymentCard item={item} /></Section>
                  {teamed && (
                    <Section id="team">
                      <Card title="Your team">
                        {registration.registrationData.teamName ? <><p className="text-xl font-semibold [overflow-wrap:anywhere]">{registration.registrationData.teamName}</p><ul className="mt-3 space-y-1"><li>{registration.fullName} <span className="text-muted">(you)</span></li>{people.map((name, i) => <li key={i}>{name}</li>)}</ul></>
                        : <Empty className="m-0" title="No team is recorded for you.">If you are in one, ask the organisers to add it.</Empty>}
                      </Card>
                    </Section>
                  )}
                  <Card title="Your registration"><Entered registration={registration} /></Card>
                </div>
              </div>
            </div>
          </>
        );
      }}
    </Loaded>
  );
}

export function ScheduleScreen({ eventId }: { eventId: string }) {
  const event = usePortalEvent(eventId);
  const schedule = useSchedule(eventId);
  return (
    <>
      <PageHeader title="Schedule" lead={event.data?.name}><ButtonLink variant="secondary" href={`/portal/my-events/${encodeURIComponent(eventId)}`}>Back to the event</ButtonLink></PageHeader>
      <Card><Loaded query={schedule}>{(entries) => entries.length ? <ScheduleList entries={entries} /> : <Empty className="m-0" title="No schedule has been released yet.">You&apos;ll get a notification when it is.</Empty>}</Loaded></Card>
    </>
  );
}

export function ResourcesScreen({ eventId }: { eventId: string }) {
  const event = usePortalEvent(eventId);
  const resources = useResources(eventId);
  const rules = useRules(eventId);
  return (
    <>
      <PageHeader title="Resources" lead={event.data?.name}><ButtonLink variant="secondary" href={`/portal/my-events/${encodeURIComponent(eventId)}`}>Back to the event</ButtonLink></PageHeader>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title="Links and documents"><Loaded query={resources}>{(list) => list.length ? <div className="-my-3"><Resources resources={list} /></div> : <Empty className="m-0" title="No resources have been released yet." />}</Loaded></Card>
        <Card title="Rules and guidelines"><Loaded query={rules}>{(list) => list.length ? <div className="-my-3"><Rules rules={list} /></div> : <Empty className="m-0" title="No rules have been released yet." />}</Loaded></Card>
      </div>
    </>
  );
}
