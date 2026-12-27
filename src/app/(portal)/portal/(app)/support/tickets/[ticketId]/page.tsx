import type { Metadata } from "next";
import { TicketPage } from "@/components/portal/support/TicketPage";

export const metadata: Metadata = { title: "Ticket" };

export default async function Page({ params }: PageProps<"/portal/support/tickets/[ticketId]">) {
  const { ticketId } = await params;
  return <TicketPage key={ticketId} id={decodeURIComponent(ticketId)} />;
}
