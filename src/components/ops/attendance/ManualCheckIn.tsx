"use client";

import { ArrowLeft, Check } from "lucide-react";
import { useState } from "react";
import { messageOf } from "@/lib/api";
import { useCheckIn } from "@/lib/hooks/mutations";
import { currentSession, isSame, isSeveral, sessionName } from "@/lib/utils/sessions";
import type { OpsEvent, Participant, Session } from "@/types";
import { ParticipantSearch } from "../participants/ParticipantSearch";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import { useToast } from "../ui/Toast";
import { AttendanceStatus } from "./AttendanceStatus";
import { CheckInOutcome, type Outcome } from "./CheckInOutcome";

/** Find a person, look at who they are, then mark them present. */
export function ManualCheckIn({ event, session: picked }: { event: OpsEvent; /** Undefined follows the clock. */ session?: Session }) {
  const checkIn = useCheckIn(event.id);
  const session = picked ?? currentSession(event);
  const several = isSeveral(event);
  const toast = useToast();
  const [chosen, setChosen] = useState<Participant>();
  const [result, setResult] = useState<Outcome>();
  const restart = () => { setChosen(undefined); setResult(undefined); };

  const mark = (person: Participant) =>
    checkIn.mutate({ who: person.id, session: picked }, {
      onSuccess: (answer) => {
        setResult(answer);
        if (answer.outcome === "CHECKED_IN") toast(`${person.name} checked in`);
      },
      onError: (error) => setResult({ outcome: "FAILED", message: messageOf(error) }),
    });

  const next = <Button variant={result?.outcome === "CHECKED_IN" ? "inverse" : "primary"} onClick={restart} autoFocus>Next participant</Button>;

  return (
    <Card title="Manual check-in" note="For anyone without a pass, or when a code won't scan">
      {!chosen ? (
        <ParticipantSearch eventId={event.id} session={session} onSelect={setChosen} />
      ) : result ? (
        <CheckInOutcome
          result={result} several={several}
          action={result.outcome === "FAILED" ? <div className="flex flex-wrap gap-3"><Button onClick={() => mark(chosen)} pending={checkIn.isPending && "Checking in"}>Try again</Button><Button variant="secondary" onClick={restart}>Cancel</Button></div> : next}
        />
      ) : chosen.checkIns.some((c) => isSame(c, session)) ? (
        // Known before asking: they are in the list as present.
        <CheckInOutcome several={several} result={{ outcome: "ALREADY_CHECKED_IN", session, participant: chosen }} action={next} />
      ) : (
        <div>
          <button type="button" onClick={restart} className="-ml-2 inline-flex min-h-10 items-center gap-1.5 px-2 text-sm text-muted hover:text-obsidian"><ArrowLeft size={16} aria-hidden />Search again</button>
          <p className="display mt-3 text-3xl">{chosen.name}</p>
          <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 [overflow-wrap:anywhere]">
            {[["Participant ID", chosen.code], ["Registration number", chosen.registrationNumber], ["College", chosen.college], ["Phone", chosen.phone]].map(([term, value]) => (
              <div key={term} className="contents"><dt className="text-muted">{term}</dt><dd>{value}</dd></div>
            ))}
            <dt className="text-muted">{several ? sessionName(session) : "Attendance"}</dt><dd><AttendanceStatus present={false} /></dd>
          </dl>
          <Button size="lg" className="mt-7 w-full" onClick={() => mark(chosen)} pending={checkIn.isPending && "Checking in"} autoFocus><Check size={20} aria-hidden />Mark present</Button>
        </div>
      )}
    </Card>
  );
}
