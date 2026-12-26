import type { Metadata } from "next";
import { EventPortalPage } from "@/components/ops/portal/EventPortalPage";

export const metadata: Metadata = { title: "Participant portal" };

export default async function Page({ params }: PageProps<"/ops/events/[eventId]/portal">) {
  const { eventId } = await params;
  const id = decodeURIComponent(eventId);
  return <EventPortalPage key={id} eventId={id} />;
}
