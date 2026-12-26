import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginScreen } from "@/components/portal/Auth";

export const metadata: Metadata = { title: { absolute: "DSCS Events" } };

export default function Page() {
  return <Suspense><LoginScreen start="participant" home /></Suspense>;
}
