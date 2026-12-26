"use client";

import { UserRoundSearch } from "lucide-react";
import { useRef, useState } from "react";
import { messageOf } from "@/lib/api";
import { useScan } from "@/lib/hooks/mutations";
import type { OpsEvent } from "@/types";
import { Button, ButtonLink } from "../ui/Button";
import { PageHeader } from "../ui/Card";
import { CheckInOutcome, type Outcome } from "./CheckInOutcome";
import { EventNotice } from "./EventNotice";
import { QRScanner } from "./QRScanner";

/** How long the same pass is ignored after the camera last saw it, so holding it up counts once. */
const SAME_PASS_MS = 3000;

export function ScannerPage({ event }: { event: OpsEvent }) {
  const scan = useScan(event.id);
  const [result, setResult] = useState<Outcome>();
  const [done, setDone] = useState(0);
  const last = useRef({ text: "", at: 0 });
  const sending = useRef(false);

  const send = async (text: string) => {
    if (sending.current) return;
    sending.current = true;
    try {
      const answer = await scan.mutateAsync(text);
      setResult(answer);
      if (answer.outcome === "CHECKED_IN") setDone((n) => n + 1);
      navigator.vibrate?.(answer.outcome === "CHECKED_IN" ? 80 : [80, 60, 80, 60, 80]);
    } catch (error) {
      setResult({ outcome: "FAILED", message: messageOf(error) });
      navigator.vibrate?.([80, 60, 80, 60, 80]);
    } finally {
      // Counted from the answer, so a slow network doesn't use up the pause.
      last.current = { text, at: Date.now() };
      sending.current = false;
    }
  };

  const onCode = (text: string) => {
    if (sending.current) return;
    const same = text === last.current.text && Date.now() - last.current.at < SAME_PASS_MS;
    last.current = { text, at: Date.now() };
    if (!same) void send(text);
  };

  return (
    <>
      <PageHeader title="Scan passes" lead={`Checking people in to ${event.name}.`}>
        <ButtonLink href="/ops/attendance" variant="secondary"><UserRoundSearch size={18} aria-hidden />Search by name instead</ButtonLink>
      </PageHeader>
      <EventNotice event={event} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <QRScanner onCode={onCode} busy={scan.isPending} />
        <div aria-busy={scan.isPending}>
          {result ? (
            <CheckInOutcome
              result={result}
              action={
                result.outcome === "FAILED" ? <Button onClick={() => void send(last.current.text)} pending={scan.isPending && "Checking"}>Try this pass again</Button>
                : result.outcome === "INVALID" ? <ButtonLink href="/ops/attendance">Search by name instead</ButtonLink>
                : undefined
              }
            />
          ) : (
            <div className="rounded-card border-[1.5px] border-dashed border-edge p-6"><p className="text-lg font-medium">Nothing scanned yet</p><p className="mt-1 text-muted">Each pass is checked in as soon as it is read. The participant&apos;s name appears here.</p></div>
          )}
          <p className="mt-4 px-1 text-muted">{done} checked in on this device since you opened this page.</p>
        </div>
      </div>
    </>
  );
}
