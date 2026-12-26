import type { Metadata } from "next";
import { MyEventScreen } from "@/components/portal/MyEvent";

export const metadata: Metadata = { title: "My event" };

export default async function Page({ params }: PageProps<"/portal/my-events/[eventId]">) {
  const { eventId } = await params;
  return <MyEventScreen key={eventId} eventId={decodeURIComponent(eventId)} />;
}
