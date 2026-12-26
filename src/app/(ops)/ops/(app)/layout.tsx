import type { ReactNode } from "react";
import { OpsShell } from "@/components/ops/layout/OpsShell";

export default function OpsAppLayout({ children }: { children: ReactNode }) {
  return <OpsShell>{children}</OpsShell>;
}
