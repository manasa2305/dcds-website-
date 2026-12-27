import type { ComponentProps } from "react";
import type { Announcement, MyEvent, PortalEventStatus, Registration } from "@/types/portal";
import { Badge } from "../ops/ui/Badge";

type Tone = NonNullable<ComponentProps<typeof Badge>["tone"]>;

const statuses: Record<PortalEventStatus, [Tone, string]> = {
  UPCOMING: ["outline", "Upcoming"],
  REGISTRATION_OPEN: ["strong", "Registration open"],
  REGISTRATION_CLOSED: ["outline", "Registration closed"],
  PAYMENT_VERIFICATION: ["outline", "Checking payments"],
  BRIEFING: ["strong", "Briefing"],
  LIVE: ["solid", "Live"],
  PAUSED: ["strong", "Paused"],
  COMPLETED: ["soft", "Completed"],
  CANCELLED: ["outline", "Cancelled"],
};
export const eventStatusLabel = (status: PortalEventStatus) => statuses[status][1];
export function PortalStatus({ status }: { status: PortalEventStatus }) {
  const [tone, label] = statuses[status];
  return (
    <Badge tone={tone}>
      {status === "LIVE" && <span aria-hidden className="size-2 rounded-full bg-white" />}
      {status === "CANCELLED" ? <s>{label}</s> : label}
    </Badge>
  );
}

export function RegistrationBadge({ status }: { status: Registration["registrationStatus"] }) {
  const [tone, label] = ({ PENDING: ["strong", "Not confirmed yet"], CONFIRMED: ["solid", "Confirmed"], CANCELLED: ["outline", "Cancelled"] } as const)[status];
  return <Badge tone={tone}>{label}</Badge>;
}

/** Waiting for a receipt and waiting for an organiser are both PENDING, but only one of them needs the participant. */
export function paymentState(registration: Pick<Registration, "paymentStatus">, hasReceipt: boolean) {
  const { paymentStatus: status } = registration;
  if (status === "PENDING") return hasReceipt ? (["outline", "Payment pending verification"] as const) : (["strong", "Receipt needed"] as const);
  return ({ NOT_REQUIRED: ["soft", "Payment not required"], APPROVED: ["solid", "Payment approved"], REJECTED: ["strong", "Payment rejected"] } as const)[status];
}
export function PaymentBadge({ registration, hasReceipt }: { registration: Registration; hasReceipt: boolean }) {
  const [tone, label] = paymentState(registration, hasReceipt);
  return <Badge tone={tone}>{label}</Badge>;
}
/** True when the next step is the participant's: a first receipt, or a new one after a rejection. */
export const needsPayment = ({ registration, receipt }: Pick<MyEvent, "registration" | "receipt">) =>
  registration.registrationStatus !== "CANCELLED" && (registration.paymentStatus === "REJECTED" || (registration.paymentStatus === "PENDING" && !receipt));

/** Whether the pass can be used, which the server decides: it sends the code only when it can. */
export function ticketState({ event, registration: r }: Pick<MyEvent, "event" | "registration">) {
  if (r.registrationStatus === "CANCELLED") return ["outline", "Cancelled"] as const;
  if (r.checkedInAt && !(event.endDate && event.endDate !== event.eventDate)) return ["soft", "Checked in"] as const;
  if (event.currentStatus === "CANCELLED") return ["outline", "Event cancelled"] as const;
  if (event.currentStatus === "COMPLETED") return ["soft", "Event over"] as const;
  return r.ticketReady ? (["solid", "Ticket ready"] as const) : (["strong", "Ticket waits for payment"] as const);
}

/** "CHALLENGE_UPDATE" to "Challenge update", for lists of plain choices. */
export function words(value: string) {
  const text = value.replace(/_/g, " ");
  const kept = text.startsWith("CTF") ? 3 : 1;
  return text.slice(0, kept) + text.slice(kept).toLowerCase();
}
export const options = <T extends string>(values: readonly T[]) => values.map((value) => [value, words(value)] as const);

export function PriorityBadge({ priority }: { priority: Announcement["priority"] }) {
  if (priority === "NORMAL") return null;
  return <Badge tone={priority === "URGENT" ? "solid" : "strong"}>{priority === "URGENT" ? "Urgent" : "High priority"}</Badge>;
}
