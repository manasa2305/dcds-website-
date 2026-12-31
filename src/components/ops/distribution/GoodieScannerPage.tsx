"use client";

import { Check, CircleAlert, History, PackageX, UserRoundSearch, X, type LucideIcon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { ApiError, messageOf } from "@/lib/api";
import { useScanGoodie } from "@/lib/hooks/mutations";
import { useGoodies } from "@/lib/hooks/queries";
import { can } from "@/lib/permissions";
import { formatNumber } from "@/lib/utils/format";
import type { Goodie, GoodieScanResult, OpsEvent } from "@/types";
import { invalidReasons, OutcomePanel } from "../attendance/CheckInOutcome";
import { EventNotice } from "../attendance/EventNotice";
import { QRScanner } from "../attendance/QRScanner";
import { buzz, ownerOf, usePasses } from "../attendance/usePasses";
import { useUser } from "../layout/OpsShell";
import { Button, ButtonLink } from "../ui/Button";
import { Card, PageHeader } from "../ui/Card";
import { Select } from "../ui/Select";
import { Empty, Loaded } from "../ui/States";

type Outcome = GoodieScanResult | { outcome: "REFUSED"; code: "LIMIT_REACHED" | "OUT_OF_STOCK" | "OTHER"; message: string } | { outcome: "FAILED"; message: string };

/** The server decided. After anything else, such as a lost connection, the item may or may not have been recorded. */
const decided = (error: unknown): error is ApiError => error instanceof ApiError && !["NETWORK", "SERVER", "CONTRACT"].includes(error.code);

const refusals: Record<Extract<Outcome, { outcome: "REFUSED" }>["code"], [icon: LucideIcon, title: string]> = {
  LIMIT_REACHED: [History, "Already received"], OUT_OF_STOCK: [PackageX, "Out of stock"], OTHER: [X, "Not given"],
};

function GoodieOutcome({ result, action }: { result: Outcome; action?: ReactNode }) {
  const heavy = "border-[3px] border-obsidian bg-white";
  const striped = "hatched border-[3px] border-obsidian";
  if (result.outcome === "ISSUED") {
    const { participantName, participantCode, goodieName } = result.distribution;
    return (
      <OutcomePanel good icon={Check} title="Hand it over" className="bg-obsidian text-white" action={action}>
        <p className="text-2xl leading-tight font-semibold">{participantName}</p>
        <p className="mt-1.5 opacity-80">{participantCode}</p>
        <p className="mt-4 text-xl font-medium">1 × {goodieName}</p>
        {!result.present && <p className="mt-4 w-fit bg-white px-2 py-1 text-obsidian">They were never checked in to this event.</p>}
      </OutcomePanel>
    );
  }
  if (result.outcome === "REFUSED") {
    const [icon, title] = refusals[result.code];
    return <OutcomePanel icon={icon} title={title} className={heavy} action={action}><p className="text-lg">{result.message}</p></OutcomePanel>;
  }
  const failed = result.outcome === "FAILED";
  return (
    <OutcomePanel icon={failed ? CircleAlert : X} title={failed ? "Not confirmed" : "Not valid"} className={striped} action={action}>
      <p className="w-fit bg-white px-2 py-1 text-lg">{failed ? result.message : invalidReasons[result.reason]}</p>
    </OutcomePanel>
  );
}

function Scanning({ event, goodies }: { event: OpsEvent; goodies: Goodie[] }) {
  const admin = can(useUser(), "inventory:view");
  const mine = goodies.filter((g) => admin || g.staffCanIssue);
  const scan = useScanGoodie(event.id);
  const [chosen, setChosen] = useState("");
  const [result, setResult] = useState<Outcome>();
  const [done, setDone] = useState(0);
  const goodie = mine.find((g) => g.id === chosen) ?? (mine.length === 1 ? mine[0] : undefined);
  /** One ID for each intended item. Until the server has answered, the same person and item keep it, so nothing is given out twice. */
  const request = useRef({ about: "", id: "" });

  const passes = usePasses(async (token) => {
    if (!goodie) return false;
    const about = `${goodie.id} ${ownerOf(token)}`;
    if (request.current.about !== about) request.current = { about, id: crypto.randomUUID() };
    let next: Outcome;
    try {
      next = await scan.mutateAsync({ token, goodieId: goodie.id, requestId: request.current.id });
      if (next.outcome === "ISSUED") {
        setDone((n) => n + 1);
        request.current = { about: "", id: "" };
      }
    } catch (error) {
      if (decided(error)) {
        next = { outcome: "REFUSED", code: error.code === "LIMIT_REACHED" || error.code === "OUT_OF_STOCK" ? error.code : "OTHER", message: error.message };
        request.current = { about: "", id: "" };
      } else next = { outcome: "FAILED", message: messageOf(error) };
    }
    setResult(next);
    buzz(next.outcome === "ISSUED");
    return next.outcome === "ISSUED" || next.outcome === "REFUSED";
  });

  if (!mine.length) return <Card><Empty title={goodies.length ? "Only admins can hand out this event's goodies." : "There are no goodies for this event yet."} /></Card>;
  const options = mine.map((g) => [g.id, `${g.name} (${g.remaining ? `${formatNumber(g.remaining)} in stock` : "out of stock"})`] as const);
  return (
    <>
      <div className="mb-4 max-w-xl">
        <Select
          label="Goodie to hand out" value={goodie?.id ?? ""} disabled={scan.isPending} options={goodie ? options : [["", "Choose one"], ...options]}
          hint={goodie ? `Each scan gives one. Up to ${formatNumber(goodie.maxPerParticipant)} for each person.` : undefined}
          onChange={(e) => { setChosen(e.target.value); setResult(undefined); passes.forget(); }}
        />
      </div>
      {!goodie ? <div className="rounded-card border-[1.5px] border-dashed border-edge p-6"><p className="text-lg font-medium">Choose what you are handing out</p><p className="mt-1 text-muted">The camera starts after that.</p></div> : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <QRScanner onCode={passes.onCode} busy={scan.isPending} />
          <div aria-busy={scan.isPending}>
            {result ? (
              <GoodieOutcome
                result={result}
                action={
                  result.outcome === "FAILED" ? <Button onClick={passes.again} pending={scan.isPending && "Checking"}>Try this pass again</Button>
                  : result.outcome === "INVALID" ? <ButtonLink href="/ops/distribution">Search by name instead</ButtonLink>
                  : undefined
                }
              />
            ) : (
              <div className="rounded-card border-[1.5px] border-dashed border-edge p-6"><p className="text-lg font-medium">Nothing scanned yet</p><p className="mt-1 text-muted">One {goodie.name} is recorded as soon as a pass is read. Hand it over when the name appears here.</p></div>
            )}
            {result?.outcome === "ISSUED" && <p className="mt-4 px-1 font-medium">Compare the name with their ID card.</p>}
            <p className="mt-4 px-1 text-muted">{done} handed out on this device since you opened this page.</p>
          </div>
        </div>
      )}
    </>
  );
}

export function GoodieScannerPage({ event }: { event: OpsEvent }) {
  return (
    <>
      <PageHeader title="Scan for goodies" lead={`Handing out goodies at ${event.name}.`}>
        <ButtonLink href="/ops/distribution" variant="secondary"><UserRoundSearch size={18} aria-hidden />Search by name instead</ButtonLink>
      </PageHeader>
      <EventNotice event={event} />
      <Loaded query={useGoodies(event.id)}>{(goodies) => <Scanning event={event} goodies={goodies} />}</Loaded>
    </>
  );
}
