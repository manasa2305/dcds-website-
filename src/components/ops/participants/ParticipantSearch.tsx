"use client";

import { useDeferredValue, useState } from "react";
import { useParticipants } from "@/lib/hooks/queries";
import { matchParticipants } from "@/lib/utils/search";
import { isSame } from "@/lib/utils/sessions";
import type { Participant, Session } from "@/types";
import { AttendanceStatus } from "../attendance/AttendanceStatus";
import { SearchInput } from "../ui/Input";
import { Empty, Loaded } from "../ui/States";

const SHOWN = 7;

/** Finds one person at a desk. The list is already on the device, so answers appear while typing. */
export function ParticipantSearch({ eventId, session, onSelect }: { eventId: string; /** Show who is present then, instead of who came at all. */ session?: Session; onSelect: (participant: Participant) => void }) {
  const people = useParticipants(eventId);
  const [text, setText] = useState("");
  const query = useDeferredValue(text.trim());
  return (
    <Loaded query={people} rows={3}>
      {(all) => {
        const found = query ? matchParticipants(all, query) : [];
        return (
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              // Read afresh: a fast typist can press Enter before the list has caught up.
              const now = matchParticipants(all, text);
              if (text.trim() && now.length === 1) onSelect(now[0]);
            }}
          >
            <SearchInput label="Name, participant ID or registration number" value={text} onChange={(e) => setText(e.target.value)} autoFocus />
            <p role="status" className="mt-2 text-sm text-muted">
              {!query ? `${all.length} registered` : found.length > SHOWN ? `${found.length} matches. Keep typing to narrow them down.` : `${found.length} ${found.length === 1 ? "match" : "matches"}`}
            </p>
            {query && found.length === 0 && <Empty className="mt-5 ml-0" title="Nobody matches that.">Check the spelling, or that the right event is chosen at the top.</Empty>}
            <ul className="mt-2">
              {found.slice(0, SHOWN).map((p) => (
                <li key={p.id} className="border-b border-line last:border-0">
                  <button type="button" onClick={() => onSelect(p)} className="flex w-full items-center justify-between gap-4 rounded-field px-3 py-3 text-left transition-colors hover:bg-studio">
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{p.name}</span>
                      <span className="block truncate text-sm text-muted">{p.code}, {p.registrationNumber}</span>
                    </span>
                    <AttendanceStatus present={session ? p.checkIns.some((c) => isSame(c, session)) : Boolean(p.attendance)} />
                  </button>
                </li>
              ))}
            </ul>
          </form>
        );
      }}
    </Loaded>
  );
}
