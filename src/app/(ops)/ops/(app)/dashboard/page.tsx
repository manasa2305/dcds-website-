import type { Metadata } from "next";
import { OverviewScreen } from "@/components/ops/screens";

export const metadata: Metadata = { title: "Overview" };

export default function Page() {
  return <OverviewScreen />;
}
