import type { Metadata } from "next";
import { ScannerScreen } from "@/components/ops/screens";

export const metadata: Metadata = { title: "Scan passes" };

export default function Page() {
  return <ScannerScreen />;
}
