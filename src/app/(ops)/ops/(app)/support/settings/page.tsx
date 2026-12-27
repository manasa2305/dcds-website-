import type { Metadata } from "next";
import { SupportSettingsPage } from "@/components/ops/support/SupportSettingsPage";

export const metadata: Metadata = { title: "Manage support" };

export default function Page() {
  return <SupportSettingsPage />;
}
