import type { Metadata } from "next";
import { EventDetails } from "@/components/ops/events/EventDetails";

export const metadata: Metadata = { title: "Event" };

export default async function Page({ params }: PageProps<"/ops/events/[eventId]">) {
  const { eventId } = await params;
  const id = decodeURIComponent(eventId);
  return <EventDetails key={id} eventId={id} />;
}
