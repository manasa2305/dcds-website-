import { Check, CircleAlert, CloudOff, History, X } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "@/lib/utils/cx";
import { formatDateTime, formatTime } from "@/lib/utils/format";
import type { CheckInResult } from "@/types";
import { methodLabel } from "./AttendanceStatus";

export type Outcome =
  | CheckInResult
  | { outcome: "FAILED"; message: string }
  | { outcome: "QUEUED_OFFLINE"; participantName?: string; participantCode?: string; scannedAt: string; note?: string };

const reasons: Record<Extract<CheckInResult, { outcome: "INVALID" }>["reason"], string> = {
  UNKNOWN_CODE: "This isn't a pass for a registered participant.",
  WRONG_EVENT: "This pass belongs to a different event.",
  TOKEN_EXPIRED: "This QR pass expired. Ask the attendee to refresh their live pass.",
  TOKEN_REVOKED: "This QR pass was replaced or revoked. Ask for the latest code.",
  TOKEN_USED: "This one-time QR pass has already been used.",
};

/**
 * The answer, readable from arm's length: solid black for yes, a heavy outline for
 * already in or queued offline, stripes for no. Each also has its own icon and words.
 */
export function CheckInOutcome({ result, action }: { result: Outcome; action?: ReactNode }) {
  const person = "participant" in result ? result.participant : undefined;
  const alreadyTime = result.outcome === "ALREADY_CHECKED_IN" && person?.attendance ? formatTime(person.attendance.checkedInAt) : "";
  const look = {
    CHECKED_IN: { icon: Check, title: "Checked in", className: "bg-obsidian text-white" },
    ALREADY_CHECKED_IN: {
      icon: History,
      title: alreadyTime ? `Already checked in at ${alreadyTime}` : "Already checked in",
      className: "border-[3px] border-obsidian bg-white",
    },
    QUEUED_OFFLINE: {
      icon: CloudOff,
      title: "Saved locally — pending sync",
      className: "border-[3px] border-dashed border-obsidian bg-wash",
    },
    INVALID: { icon: X, title: "Not valid", className: "hatched border-[3px] border-obsidian" },
    FAILED: { icon: CircleAlert, title: "Not recorded", className: "hatched border-[3px] border-obsidian" },
  }[result.outcome];

  return (
    <div role={result.outcome === "CHECKED_IN" || result.outcome === "QUEUED_OFFLINE" ? "status" : "alert"} className={cx("rounded-card p-6", look.className)}>
      <div className="flex items-center gap-3">
        <look.icon size={30} strokeWidth={2.6} aria-hidden className="shrink-0" />
        <p className="display text-[1.6rem] leading-tight">{look.title}</p>
      </div>
      {person ? (
        <div className="mt-5">
          <p className="text-2xl leading-tight font-semibold">{person.name}</p>
          <p className="mt-1.5 opacity-80">{person.code}, {person.registrationNumber}</p>
          <p className="opacity-80">{person.college}</p>
          {person.attendance && (
            <p className="mt-4 text-sm opacity-80">
              {result.outcome === "ALREADY_CHECKED_IN" ? "First checked in " : ""}{formatDateTime(person.attendance.checkedInAt)}, {methodLabel[person.attendance.method]}, by {person.attendance.checkedInBy}
            </p>
          )}
        </div>
      ) : result.outcome === "QUEUED_OFFLINE" ? (
        <div className="mt-4">
          {result.participantName && <p className="text-xl font-semibold">{result.participantName}</p>}
          {result.participantCode && <p className="text-sm text-muted">{result.participantCode}</p>}
          <p className="mt-2 text-sm text-muted">
            Captured on this device at {formatTime(result.scannedAt)}. Not confirmed by the server yet — will sync automatically when you reconnect.
          </p>
          {result.note && <p className="mt-2 text-sm font-medium">{result.note}</p>}
        </div>
      ) : (
        <p className="mt-4 w-fit bg-white px-2 py-1 text-lg">{result.outcome === "INVALID" ? reasons[result.reason] : result.outcome === "FAILED" ? result.message : null}</p>
      )}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
