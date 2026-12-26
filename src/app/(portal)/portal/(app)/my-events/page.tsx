import type { Metadata } from "next";
import { MyEventsScreen } from "@/components/portal/Home";

export const metadata: Metadata = { title: "My events" };

export default function Page() {
  return <MyEventsScreen />;
}
