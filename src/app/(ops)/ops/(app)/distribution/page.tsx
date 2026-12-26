import type { Metadata } from "next";
import { DistributionScreen } from "@/components/ops/screens";

export const metadata: Metadata = { title: "Distribution" };

export default function Page() {
  return <DistributionScreen />;
}
