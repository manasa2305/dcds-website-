import type { Metadata } from "next";
import { AttendanceScreen } from "@/components/ops/screens";

export const metadata: Metadata = { title: "Attendance" };

export default function Page() {
  return <AttendanceScreen />;
}
