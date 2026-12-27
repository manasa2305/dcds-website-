"use client";

import { currentSession, isSeveral, openSessions, sessionKey, sessionName } from "@/lib/utils/sessions";
import type { OpsEvent, Session } from "@/types";
import { Select } from "../ui/Select";

/** Which morning or evening people are checked in for. Undefined follows the clock. Nothing to choose at an event of one day. */
export function SessionPicker({ event, value, onChange }: { event: OpsEvent; value: Session | undefined; onChange: (session: Session | undefined) => void }) {
  if (!isSeveral(event)) return null;
  const open = openSessions(event);
  return (
    <div className="mb-4 rounded-card bg-white p-5">
      <Select label="Taking attendance for" value={value ? sessionKey(value) : ""} onChange={(e) => onChange(open.find((s) => sessionKey(s) === e.target.value))} className="max-w-sm"
        options={[["", `Now: ${sessionName(currentSession(event)).toLowerCase()}`], ...open.map((s) => [sessionKey(s), sessionName(s)] as const)]}
        hint={value ? "This stays until you change it back." : "Changes by itself with the day and time."} />
    </div>
  );
}
