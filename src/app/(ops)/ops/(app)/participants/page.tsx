import type { Metadata } from "next";
import { Suspense } from "react";
import { ParticipantsScreen } from "@/components/ops/screens";

export const metadata: Metadata = { title: "Participants" };

export default function Page() {
  return <Suspense><ParticipantsScreen /></Suspense>;
}
