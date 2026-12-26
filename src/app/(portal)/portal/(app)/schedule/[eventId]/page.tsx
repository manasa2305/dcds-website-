import type { Metadata } from "next";
import { ScheduleScreen } from "@/components/portal/MyEvent";

export const metadata: Metadata = { title: "Schedule" };

export default async function Page({ params }: PageProps<"/portal/schedule/[eventId]">) {
  const { eventId } = await params;
  return <ScheduleScreen key={eventId} eventId={decodeURIComponent(eventId)} />;
}
