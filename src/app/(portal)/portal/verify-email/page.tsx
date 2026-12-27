import type { Metadata } from "next";
import { Suspense } from "react";
import { VerifyEmailScreen } from "@/components/portal/Auth";

export const metadata: Metadata = { title: "Verify email" };

export default function Page() {
  return <Suspense><VerifyEmailScreen /></Suspense>;
}
