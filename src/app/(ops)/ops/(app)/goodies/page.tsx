import type { Metadata } from "next";
import { GoodiesScreen } from "@/components/ops/screens";

export const metadata: Metadata = { title: "Goodies inventory" };

export default function Page() {
  return <GoodiesScreen />;
}
