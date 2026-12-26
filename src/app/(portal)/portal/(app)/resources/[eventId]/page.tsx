import type { Metadata } from "next";
import { ResourcesScreen } from "@/components/portal/MyEvent";

export const metadata: Metadata = { title: "Resources" };

export default async function Page({ params }: PageProps<"/portal/resources/[eventId]">) {
  const { eventId } = await params;
  return <ResourcesScreen key={eventId} eventId={decodeURIComponent(eventId)} />;
}
