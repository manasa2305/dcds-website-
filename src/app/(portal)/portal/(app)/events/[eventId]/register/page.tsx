import type { Metadata } from "next";
import { RegisterScreen } from "@/components/portal/Register";

export const metadata: Metadata = { title: "Register" };

export default async function Page({ params }: PageProps<"/portal/events/[eventId]/register">) {
  const { eventId } = await params;
  return <RegisterScreen key={eventId} eventId={decodeURIComponent(eventId)} />;
}
