import type { Metadata } from "next";
import { ForgotScreen } from "@/components/portal/Auth";

export const metadata: Metadata = { title: "Reset your password" };

export default function Page() {
  return <ForgotScreen />;
}
