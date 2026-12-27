import type { Metadata } from "next";
import { AccountsPage } from "@/components/ops/participants/AccountsPage";

export const metadata: Metadata = { title: "Participant accounts" };

export default function Page() {
  return <AccountsPage />;
}
