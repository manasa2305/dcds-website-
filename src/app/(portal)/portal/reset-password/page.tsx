import type { Metadata } from "next";
import { ResetScreen } from "@/components/portal/Auth";

export const metadata: Metadata = { title: "Choose a new password" };

export default function Page() {
  return <ResetScreen />;
}
