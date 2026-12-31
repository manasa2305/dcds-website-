import type { Metadata } from "next";
import { GoodieScannerScreen } from "@/components/ops/screens";

export const metadata: Metadata = { title: "Scan for goodies" };

export default function Page() {
  return <GoodieScannerScreen />;
}
