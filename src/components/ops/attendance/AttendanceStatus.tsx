import { Check } from "lucide-react";
import type { Participant } from "@/types";
import { Badge } from "../ui/Badge";

export const methodLabel = { QR: "QR code", MANUAL: "Manual", OFFLINE_SYNC: "Offline sync" };

export function AttendanceStatus({ present }: { present: boolean }) {
  return present ? <Badge tone="solid"><Check size={14} strokeWidth={3} aria-hidden />Present</Badge> : <Badge tone="outline">Absent</Badge>;
}

export function MethodBadge({ method }: { method: NonNullable<Participant["attendance"]>["method"] }) {
  return <Badge tone={method === "QR" ? "strong" : "soft"}>{methodLabel[method]}</Badge>;
}
