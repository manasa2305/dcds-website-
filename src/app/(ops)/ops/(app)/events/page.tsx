import type { Metadata } from "next";
import { EventsPage } from "@/components/ops/events/EventsPage";

export const metadata: Metadata = { title: "Events" };

export default function Page() {
  return <EventsPage />;
}
