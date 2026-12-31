"use client";

import { UserRoundSearch } from "lucide-react";
import { useState } from "react";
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
import { buzz, usePasses } from "./usePasses";

export function ScannerPage({ event }: { event: OpsEvent }) {
  const scan = useScan(event.id);
  const [result, setResult] = useState<Outcome>();
  const [done, setDone] = useState(0);
  const [session, setSession] = useState<Session>();
  const passes = usePasses(async (text) => {
    try {
      const answer = await scan.mutateAsync({ who: text, session });
      setResult(answer);
      if (answer.outcome === "CHECKED_IN") setDone((n) => n + 1);
      buzz(answer.outcome === "CHECKED_IN");
      return answer.outcome !== "INVALID";
    } catch (error) {
      setResult({ outcome: "FAILED", message: messageOf(error) });
      buzz(false);
      return false;
    }
  });

  return (
    <>
      <PageHeader title="Scan passes" lead={`Checking people in to ${event.name}.`}>
        <ButtonLink href="/ops/attendance" variant="secondary"><UserRoundSearch size={18} aria-hidden />Search by name instead</ButtonLink>
      </PageHeader>
      <EventNotice event={event} />
      <SessionPicker event={event} value={session} onChange={(next) => { setSession(next); setResult(undefined); passes.forget(); }} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <QRScanner onCode={passes.onCode} busy={scan.isPending} />
        <div aria-busy={scan.isPending}>
          {result ? (
            <CheckInOutcome
              result={result} several={isSeveral(event)}
              action={
                result.outcome === "FAILED" ? <Button onClick={passes.again} pending={scan.isPending && "Checking"}>Try this pass again</Button>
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
