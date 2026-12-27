import type { Metadata } from "next";
import { ResetScreen } from "@/components/portal/Auth";

export const metadata: Metadata = { title: "Set up your account" };

export default function Page() {
  return <ResetScreen invited />;
}
