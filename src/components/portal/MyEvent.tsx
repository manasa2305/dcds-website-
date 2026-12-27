"use client";

import { useCallback } from "react";
import { portalApi } from "@/lib/api/portal";
import { useAnnouncements, useMilestones, usePortalEvent, useMyEvents, useResources, useRules, useSchedule } from "@/lib/hooks/portal";
import { formatDateTime } from "@/lib/utils/format";
import type { Registration } from "@/types/portal";
import { QRPass } from "../ops/participants/QRPass";
import { ButtonLink } from "../ops/ui/Button";
import { Card, PageHeader } from "../ops/ui/Card";
import { Empty, Loaded } from "../ops/ui/States";
import { teamWords } from "./Events";
import { needsPayment, PaymentBadge, PortalStatus, RegistrationBadge } from "./labels";
import { AnnouncementRow, eventDates, eventTimes, Facts, Progress, Prose, Resources, Rules, ScheduleList, Timeline } from "./parts";

function Entered({ registration: { registrationData: d } }: { registration: Registration }) {
  return (
    <Facts items={[
      d.name ? ["Name", d.name] : null, d.email ? ["Email", d.email] : null, d.phone ? ["Phone", d.phone] : null, d.college ? ["College", d.college] : null,
      d.department ? ["Department", d.department] : null, d.year ? ["Year", d.year] : null, d.studentNumber ? ["Student number", d.studentNumber] : null,
      d.teamName ? ["Team", d.teamName] : null, d.teamMembers?.length ? ["Members", d.teamMembers.map((m) => m.name).join(", ")] : null,
      ...(d.answers ?? []).map((a) => [a.label, a.value] as const),
    ]} />
  );
}

/** Everything the organisers have released about one event. What they haven't is said to be missing, never made up. */
export function MyEventScreen({ eventId }: { eventId: string }) {
  const mine = useMyEvents();
  const milestones = useMilestones(eventId);
  const schedule = useSchedule(eventId);
  const rules = useRules(eventId);
  const resources = useResources(eventId);
  const announcements = useAnnouncements();
  const loadRotatingToken = useCallback(() => portalApi.rotatingQr(eventId), [eventId]);
  return (
    <Loaded query={mine}>
      {(all) => {
        const item = all.find((entry) => entry.event.id === eventId);
        if (!item) return <Card><Empty title="You aren't registered for this event." action={<ButtonLink href={`/portal/events/${encodeURIComponent(eventId)}`} size="sm">See the event</ButtonLink>} /></Card>;
        const { event, registration, receipt } = item;
        const cancelled = registration.registrationStatus === "CANCELLED";
        const about = announcements.data?.filter((a) => a.eventId === event.id);
        return (
          <>
            <PageHeader title={event.name} lead={<PortalStatus status={event.currentStatus} />}>
              <ButtonLink variant="secondary" href={`/portal/events/${event.id}`}>About the event</ButtonLink>
              {!cancelled && <ButtonLink variant="secondary" href={`/portal/schedule/${event.id}`}>Schedule</ButtonLink>}
            </PageHeader>
            <div className="grid items-start gap-4 lg:grid-cols-[1fr_25rem]">
              <div className="min-w-0 space-y-4 max-lg:order-2">
                <Card title="Overview">
                  {event.description && <Prose className="-mt-2 mb-6">{event.description}</Prose>}
                  <Facts items={[
                    ["Starts", `${eventDates(event)}, ${eventTimes(event)}`], ["Where", event.venue], ["Taking part", teamWords(event)],
                    event.eventFormat !== null && ["Format", <Prose key="f">{event.eventFormat}</Prose>],
                  ]} />
                </Card>
                <Card title="Progress">
                  <Loaded query={milestones} rows={4}>
                    {({ milestones: steps, completed, total }) => steps.length ? <><Progress completed={completed} total={total} /><div className="mt-7"><Timeline milestones={steps} /></div></> : <Empty className="m-0" title="No timeline has been released yet." />}
                  </Loaded>
                </Card>
                <Card title="Announcements" flush>
                  {about?.length ? <ul>{about.map((a) => <AnnouncementRow key={a.id} announcement={a} showEvent={false} />)}</ul> : <Loaded query={announcements} rows={3}>{() => <Empty title="Nothing has been announced for this event yet." />}</Loaded>}
                </Card>
                {!cancelled && (
                  <Card title="Schedule">
                    <Loaded query={schedule} rows={4}>{(entries) => entries.length ? <ScheduleList entries={entries} titleClass="font-semibold" /> : <Empty className="m-0" title="No schedule has been released yet." />}</Loaded>
                  </Card>
                )}
                <Card title="Rules and guidelines">
                  <Loaded query={rules} rows={3}>{(list) => list.length ? <div className="-my-3"><Rules rules={list} /></div> : <Empty className="m-0" title="No rules have been released yet." />}</Loaded>
                </Card>
              </div>
              <div className="min-w-0 space-y-4">
                <Card title="Your registration">
                  <div className="flex flex-wrap gap-2"><RegistrationBadge status={registration.registrationStatus} />{!cancelled && <PaymentBadge registration={registration} hasReceipt={Boolean(receipt)} />}</div>
                  <div className="my-5"><Facts items={[["Number", registration.registrationNumber], ["Registered", formatDateTime(registration.submittedAt ?? registration.createdAt)], registration.checkedInAt !== null && ["Checked in", formatDateTime(registration.checkedInAt)]]} /></div>
                  {registration.qrToken ? <QRPass participant={{ name: registration.fullName, code: registration.code, qrToken: registration.qrToken }} loadRotatingToken={registration.checkedInAt ? undefined : loadRotatingToken} />
                  : cancelled ? <p>This registration was cancelled. Contact the organisers if you think that&apos;s a mistake.</p>
                  : <p className="text-muted">Your QR pass appears here once your payment is approved.</p>}
                  {registration.paymentStatus !== "NOT_REQUIRED" && !cancelled && <ButtonLink href={`/portal/events/${event.id}/payment`} variant={needsPayment(item) ? "primary" : "secondary"} className="mt-5 w-full">{needsPayment(item) ? (registration.paymentStatus === "REJECTED" ? "Send a new receipt" : "Send payment receipt") : "Payment details"}</ButtonLink>}
                </Card>
                <Card title="Resources">
                  <Loaded query={resources} rows={3}>{(list) => list.length ? <div className="-my-3"><Resources resources={list} /></div> : <Empty className="m-0" title="No resources have been released yet." />}</Loaded>
                </Card>
                <Card title="What you entered"><Entered registration={registration} /></Card>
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
