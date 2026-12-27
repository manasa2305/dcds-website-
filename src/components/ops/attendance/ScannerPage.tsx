"use client";

import { UserRoundSearch } from "lucide-react";
import { useRef, useState } from "react";
import { messageOf } from "@/lib/api";
import { useScan } from "@/lib/hooks/mutations";
import { isSeveral } from "@/lib/utils/sessions";
import type { OpsEvent, Session } from "@/types";
import { Button, ButtonLink } from "../ui/Button";
import { PageHeader } from "../ui/Card";
import { CheckInOutcome, type Outcome } from "./CheckInOutcome";
import { EventNotice } from "./EventNotice";
import { QRScanner } from "./QRScanner";
import { SessionPicker } from "./SessionPicker";

/** How long the same pass is ignored after the camera last saw it, so holding it up counts once. */
const SAME_PASS_MS = 3000;
/** The code on a pass keeps changing. This part says whose it is and stays. */
const ownerOf = (text: string) => /^EO-[0-9A-F]{32}/.exec(text)?.[0] ?? text;

export function ScannerPage({ event }: { event: OpsEvent }) {
  const scan = useScan(event.id);
  const [result, setResult] = useState<Outcome>();
  const [done, setDone] = useState(0);
  const [session, setSession] = useState<Session>();
  const last = useRef({ text: "", at: 0, settled: false });
  const sending = useRef(false);

  const send = async (text: string) => {
    if (sending.current) return;
    sending.current = true;
    let settled = false;
    try {
      const answer = await scan.mutateAsync({ who: text, session });
      setResult(answer);
      settled = answer.outcome !== "INVALID";
      if (answer.outcome === "CHECKED_IN") setDone((n) => n + 1);
      navigator.vibrate?.(answer.outcome === "CHECKED_IN" ? 80 : [80, 60, 80, 60, 80]);
    } catch (error) {
      setResult({ outcome: "FAILED", message: messageOf(error) });
      navigator.vibrate?.([80, 60, 80, 60, 80]);
    } finally {
      // Counted from the answer, so a slow network doesn't use up the pause.
      last.current = { text, at: Date.now(), settled };
      sending.current = false;
    }
  };

  const onCode = (text: string) => {
    if (sending.current) return;
    const { text: before, at, settled } = last.current;
    // Somebody checked in who keeps holding up the phone shows a new code, and mustn't be told they were already in.
    const same = Date.now() - at < SAME_PASS_MS && (text === before || (settled && ownerOf(text) === ownerOf(before)));
    if (same) last.current.at = Date.now();
    else void send(text);
  };

  return (
    <>
      <PageHeader title="Scan passes" lead={`Checking people in to ${event.name}.`}>
        <ButtonLink href="/ops/attendance" variant="secondary"><UserRoundSearch size={18} aria-hidden />Search by name instead</ButtonLink>
      </PageHeader>
      <EventNotice event={event} />
      <SessionPicker event={event} value={session} onChange={(next) => { setSession(next); setResult(undefined); last.current = { text: "", at: 0, settled: false }; }} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <QRScanner onCode={onCode} busy={scan.isPending} />
        <div aria-busy={scan.isPending}>
          {result ? (
            <CheckInOutcome
              result={result} several={isSeveral(event)}
              action={
                result.outcome === "FAILED" ? <Button onClick={() => void send(last.current.text)} pending={scan.isPending && "Checking"}>Try this pass again</Button>
                : result.outcome === "INVALID" ? <ButtonLink href="/ops/attendance">Search by name instead</ButtonLink>
                : undefined
              }
            />
          ) : (
            <div className="rounded-card border-[1.5px] border-dashed border-edge p-6"><p className="text-lg font-medium">Nothing scanned yet</p><p className="mt-1 text-muted">Each pass is checked in as soon as it is read. The participant&apos;s name appears here.</p></div>
          )}
          {result?.outcome === "CHECKED_IN" && <p className="mt-4 px-1 font-medium">Compare the name with their ID card.</p>}
          <p className="mt-4 px-1 text-muted">{done} checked in on this device since you opened this page.</p>
        </div>
      </div>
    </>
  );
}
