import type { Metadata } from "next";
import { MyTickets } from "@/components/portal/support/SupportHome";

export const metadata: Metadata = { title: "My tickets" };

export default function Page() {
  return <MyTickets />;
}
