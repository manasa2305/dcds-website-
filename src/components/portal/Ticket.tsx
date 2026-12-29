"use client";

import { formatDateTime } from "@/lib/utils/format";
import { isSeveral, sessionsOf } from "@/lib/utils/sessions";
import type { MyEvent } from "@/types/portal";
import { Badge } from "../ops/ui/Badge";
import { ButtonLink } from "../ops/ui/Button";
import { SessionList } from "../ops/attendance/AttendanceStatus";
import { needsPayment, ticketState } from "./labels";
import { LivePass } from "./LivePass";
import { eventDates, eventTimes } from "./parts";
import { Rings } from "./Rings";

const Line = ({ label, children }: { label: string; children: string }) => <div className="min-w-0"><dt className="text-sm text-muted">{label}</dt><dd className="font-medium [overflow-wrap:anywhere]">{children}</dd></div>;

/** The server gives a pass only once it may be used. */
export function Ticket({ item }: { item: MyEvent }) {
  const { event, registration: r } = item;
  const [tone, label] = ticketState(item);
  const days = { date: event.eventDate, endDate: event.endDate };
  const over = event.currentStatus === "COMPLETED" || event.currentStatus === "CANCELLED";
  return (
    <section aria-label={`Ticket for ${event.name}`} className="ticket overflow-hidden rounded-card bg-white">
      <div className="relative m-1.5 overflow-hidden rounded-[13px] bg-obsidian p-5 text-white">
        <Rings className="-top-28 -right-28 w-80 opacity-70" />
        <div className="relative">
          <div className="flex flex-wrap items-start justify-between gap-3"><p className="font-medium text-silver">Ticket</p><div className="on-black"><Badge tone={tone}>{label}</Badge></div></div>
          <h2 className="display mt-9 text-[1.7rem] leading-[1.05]! [overflow-wrap:anywhere]">{event.name}</h2>
        </div>
      </div>
      <div className="p-6 pt-4">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-4">
          <Line label="Name">{r.fullName}</Line><Line label="Registration number">{r.registrationNumber}</Line>
          <Line label="Date">{eventDates(event)}</Line><Line label="Time">{eventTimes(event)}</Line>
          <Line label="Venue">{event.venue}</Line>
          {r.registrationData.teamName && <Line label="Team">{r.registrationData.teamName}</Line>}
          {r.checkedInAt && !isSeveral(days) && <Line label="Checked in">{formatDateTime(r.checkedInAt)}</Line>}
        </dl>
        {isSeveral(days) && r.ticketReady && <div className="mt-6"><h3 className="mb-2 font-medium">Your attendance</h3><SessionList sessions={sessionsOf(days)} checkIns={r.checkIns} /></div>}
      </div>
      {/* The tear-off line of a paper ticket. */}
      <div aria-hidden className="relative border-t-2 border-dashed border-line before:absolute before:top-0 before:left-0 before:size-6 before:-translate-1/2 before:rounded-full before:bg-studio after:absolute after:top-0 after:right-0 after:size-6 after:translate-x-1/2 after:-translate-y-1/2 after:rounded-full after:bg-studio" />
      <div className="p-6">
        {r.ticketReady ? (over ? <p>This event is {event.currentStatus === "CANCELLED" ? "cancelled" : "over"}, so there is no QR code any more.</p> : <LivePass eventId={event.id} name={r.fullName} code={r.code} />)
        : r.registrationStatus === "CANCELLED" ? <p>This registration was cancelled. Contact the organisers if you think that&apos;s a mistake.</p>
        : needsPayment(item) ? (
          <><p>{r.paymentStatus === "REJECTED" ? "Your receipt wasn't accepted. Send a new one to get your QR code." : "Your QR code appears here once your payment is approved."}</p>
            <ButtonLink href={`/portal/events/${event.id}/payment`} className="mt-4">{r.paymentStatus === "REJECTED" ? "Send a new receipt" : "Send payment receipt"}</ButtonLink></>
        ) : <p>Your receipt is being checked. Your QR code appears here once it is approved.</p>}
      </div>
    </section>
  );
}
