import type { Metadata } from "next";
import { PaymentScreen } from "@/components/portal/PaymentPage";

export const metadata: Metadata = { title: "Payment" };

export default async function Page({ params }: PageProps<"/portal/events/[eventId]/payment">) {
  const { eventId } = await params;
  return <PaymentScreen key={eventId} eventId={decodeURIComponent(eventId)} />;
}
