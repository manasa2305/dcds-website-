import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginScreen } from "@/components/portal/Auth";

export const metadata: Metadata = { title: "Login" };

export default function Page() {
  return <Suspense><LoginScreen side="participant" /></Suspense>;
}
