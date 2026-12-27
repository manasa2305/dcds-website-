import { Check } from "lucide-react";
import { formatDateTime } from "@/lib/utils/format";
import { isSame, sessionKey, sessionName } from "@/lib/utils/sessions";
import type { Participant, Session } from "@/types";
import { Badge } from "../ui/Badge";

export const methodLabel = { QR: "QR code", MANUAL: "Manual" };

export function AttendanceStatus({ present }: { present: boolean }) {
  return present ? <Badge tone="solid"><Check size={14} strokeWidth={3} aria-hidden />Present</Badge> : <Badge tone="outline">Absent</Badge>;
}

export function MethodBadge({ method }: { method: NonNullable<Participant["attendance"]>["method"] }) {
  return <Badge tone={method === "QR" ? "strong" : "soft"}>{methodLabel[method]}</Badge>;
}

/** Every morning and evening of an event, and when someone checked in. */
export function SessionList({ sessions, checkIns }: { sessions: Session[]; checkIns: (Session & { checkedInAt: string })[] }) {
  return (
    <dl className="border-t border-line">
      {sessions.map((s) => {
        const found = checkIns.find((c) => isSame(c, s));
        return <div key={sessionKey(s)} className="flex justify-between gap-4 border-b border-line py-2.5"><dt>{sessionName(s)}</dt><dd className={found ? "font-medium" : "text-muted"}>{found ? formatDateTime(found.checkedInAt) : "Not checked in"}</dd></div>;
      })}
    </dl>
  );
}
