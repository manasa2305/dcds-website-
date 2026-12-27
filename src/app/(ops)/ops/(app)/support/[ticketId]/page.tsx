import type { Metadata } from "next";
import { OpsTicketPage } from "@/components/ops/support/OpsTicketPage";

export const metadata: Metadata = { title: "Ticket" };

export default async function Page({ params }: PageProps<"/ops/support/[ticketId]">) {
  const { ticketId } = await params;
  return <OpsTicketPage key={ticketId} id={decodeURIComponent(ticketId)} />;
}
