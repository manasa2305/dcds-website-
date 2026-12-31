import { Check, CircleAlert, History, X, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "@/lib/utils/cx";
import { formatDateTime } from "@/lib/utils/format";
import { isSame, sessionName } from "@/lib/utils/sessions";
import type { CheckInResult } from "@/types";
import { methodLabel } from "./AttendanceStatus";

export type Outcome = CheckInResult | { outcome: "FAILED"; message: string };

export const invalidReasons = {
  UNKNOWN_CODE: "This isn't a pass for a registered participant.",
  WRONG_EVENT: "This pass belongs to a different event.",
  EXPIRED_CODE: "This code has expired, so it may be a screenshot. Ask them to open their ticket in the portal.",
};

/** One answer to a scan. `good` is read out politely, and anything else at once. */
export function OutcomePanel({ good, icon: Icon, title, note, className, children, action }: { good?: boolean; icon: LucideIcon; title: string; note?: ReactNode; className: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div role={good ? "status" : "alert"} className={cx("rounded-card p-6", className)}>
      <div className="flex items-center gap-3">
        <Icon size={30} strokeWidth={2.6} aria-hidden className="shrink-0" />
        <div><p className="display text-[1.75rem]">{title}</p>{note && <p className="font-medium">{note}</p>}</div>
      </div>
      <div className="mt-5">{children}</div>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

/**
 * The answer, readable from arm's length: solid black for yes, a heavy outline for
 * already in, stripes for no. Each also has its own icon and words.
 */
export function CheckInOutcome({ result, several, action }: { result: Outcome; /** Say which morning or evening it was for. */ several?: boolean; action?: ReactNode }) {
  const look = {
    CHECKED_IN: { icon: Check, title: "Checked in", className: "bg-obsidian text-white" },
    ALREADY_CHECKED_IN: { icon: History, title: "Already checked in", className: "border-[3px] border-obsidian bg-white" },
    INVALID: { icon: X, title: "Not valid", className: "hatched border-[3px] border-obsidian" },
    FAILED: { icon: CircleAlert, title: "Not confirmed", className: "hatched border-[3px] border-obsidian" },
  }[result.outcome];
  const person = "participant" in result ? result.participant : undefined;
  const record = "session" in result ? result.participant.checkIns.find((c) => isSame(c, result.session)) : undefined;
  return (
    <OutcomePanel good={result.outcome === "CHECKED_IN"} {...look} note={several && "session" in result && sessionName(result.session)} action={action}>
      {person ? (
        <>
          <p className="text-2xl leading-tight font-semibold">{person.name}</p>
          <p className="mt-1.5 opacity-80">{person.code}, {person.registrationNumber}</p>
          <p className="opacity-80">{person.college}</p>
          {record && (
            <p className="mt-4 text-sm opacity-80">
              {result.outcome === "ALREADY_CHECKED_IN" ? "First checked in " : ""}{formatDateTime(record.checkedInAt)}, {methodLabel[record.method]}, by {record.checkedInBy}
            </p>
          )}
        </>
      ) : (
        <p className="w-fit bg-white px-2 py-1 text-lg">{result.outcome === "INVALID" ? invalidReasons[result.reason] : result.outcome === "FAILED" ? result.message : null}</p>
      )}
    </OutcomePanel>
  );
}
