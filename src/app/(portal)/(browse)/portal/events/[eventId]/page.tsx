import type { Metadata } from "next";
import { EventScreen } from "@/components/portal/Events";

export const metadata: Metadata = { title: "Event" };

export default async function Page({ params }: PageProps<"/portal/events/[eventId]">) {
  const { eventId } = await params;
  return <EventScreen key={eventId} eventId={decodeURIComponent(eventId)} />;
}
