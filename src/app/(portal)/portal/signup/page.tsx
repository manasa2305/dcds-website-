import type { Metadata } from "next";
import { SignupScreen } from "@/components/portal/Auth";

export const metadata: Metadata = { title: "Create an account" };

export default function Page() {
  return <SignupScreen />;
}
