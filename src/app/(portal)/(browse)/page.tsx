import type { Metadata } from "next";
import { EventsScreen } from "@/components/portal/Events";

export const metadata: Metadata = { title: { absolute: "DSCS Events" } };

export default function Page() {
  return <EventsScreen />;
}
