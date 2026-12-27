import type { ReactNode } from "react";
import { PortalShell } from "@/components/portal/PortalShell";

/** Pages that anyone can open. Someone signed in keeps their own navigation. */
export default function BrowseLayout({ children }: { children: ReactNode }) {
  return <PortalShell open>{children}</PortalShell>;
}
