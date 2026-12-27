import type { Metadata } from "next";
import { NewTicket } from "@/components/portal/support/NewTicket";

export const metadata: Metadata = { title: "Submit a ticket" };

export default async function Page({ searchParams }: PageProps<"/portal/support/new">) {
  const { category } = await searchParams;
  return <NewTicket category={typeof category === "string" ? category : undefined} />;
}
