import type { Metadata } from "next";
import { SupportHome } from "@/components/portal/support/SupportHome";

export const metadata: Metadata = { title: "Help & Support" };

export default function Page() {
  return <SupportHome />;
}
