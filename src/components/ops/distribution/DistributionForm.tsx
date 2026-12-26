"use client";

import { ArrowLeft, Minus, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { messageOf } from "@/lib/api";
import { useIssueGoodie } from "@/lib/hooks/mutations";
import { useDistributions, useGoodies } from "@/lib/hooks/queries";
import { can } from "@/lib/permissions";
import { cx } from "@/lib/utils/cx";
import { formatDateTime, formatNumber } from "@/lib/utils/format";
import type { Distribution, Goodie, Participant } from "@/types";
import { AttendanceStatus } from "../attendance/AttendanceStatus";
import { useUser } from "../layout/OpsShell";
import { ParticipantSearch } from "../participants/ParticipantSearch";
import { Button, IconButton } from "../ui/Button";
import { Card } from "../ui/Card";
import { FormError } from "../ui/Input";
import { Empty, Loaded } from "../ui/States";
import { useToast } from "../ui/Toast";

type Choice = { goodie: Goodie; had: number; allowed: number; refusal?: string };

/** What each person may still be given. A guide for the desk: the backend decides again when an item is issued. */
function choicesFor(goodies: Goodie[], theirs: Distribution[], admin: boolean): Choice[] {
  return goodies.map((goodie) => {
    const had = theirs.reduce((sum, d) => sum + (d.goodieId === goodie.id ? d.quantity : 0), 0);
    const left = goodie.maxPerParticipant - had;
    const refusal = left <= 0 ? "Already received" : goodie.remaining === 0 ? "Out of stock" : !admin && !goodie.staffCanIssue ? "Admins only" : undefined;
    return { goodie, had, allowed: refusal ? 0 : Math.min(left, goodie.remaining), refusal };
  });
}

function IssueTo({ participant: p, goodies, theirs, onDone }: { participant: Participant; goodies: Goodie[]; theirs: Distribution[]; onDone: () => void }) {
  const admin = can(useUser(), "inventory:view");
  const issue = useIssueGoodie(p.eventId);
  const toast = useToast();
  const [goodieId, setGoodieId] = useState<string>();
  const [wanted, setWanted] = useState(1);
  const choices = choicesFor(goodies, theirs, admin);
  const chosen = choices.find((c) => c.goodie.id === goodieId && !c.refusal);
  const quantity = Math.min(wanted, chosen?.allowed ?? 1);
  // One id for each intended issue. Trying again after a lost connection sends the same one.
  const requestId = useRef<string>(undefined);
  const change = (update: () => void) => { requestId.current = undefined; issue.reset(); update(); };

  const send = () => {
    if (!chosen || issue.isPending) return;
    requestId.current ??= crypto.randomUUID();
    issue.mutate(
      { participantId: p.id, goodieId: chosen.goodie.id, quantity, requestId: requestId.current },
      { onSuccess: (d) => change(() => { toast(`${d.quantity} × ${d.goodieName} issued to ${d.participantName}`); setGoodieId(undefined); setWanted(1); }) },
    );
  };

  return (
    <div>
      <button type="button" onClick={onDone} disabled={issue.isPending} className="-ml-2 inline-flex min-h-10 items-center gap-1.5 px-2 text-sm text-muted hover:text-obsidian"><ArrowLeft size={16} aria-hidden />Search again</button>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-xl font-semibold">{p.name}</p><p className="text-muted">{p.code}, {p.registrationNumber}</p></div>
        <AttendanceStatus present={Boolean(p.attendance)} />
      </div>
      {!p.attendance && <p className="mt-4 rounded-field bg-studio px-4 py-3">Not checked in yet. Make sure they are here before handing anything over.</p>}

      <fieldset disabled={issue.isPending} className="mt-6">
        <legend className="mb-3 font-medium">Choose a goodie</legend>
        {!choices.length && <Empty className="m-0" title="There are no goodies for this event yet." />}
        <div className="grid gap-2">
          {choices.map(({ goodie: g, had, refusal }) => (
            <label key={g.id} className={cx("flex items-center gap-4 rounded-field px-4 py-3 shadow-[inset_0_0_0_1.5px_var(--color-line)] transition-shadow has-checked:shadow-[inset_0_0_0_2.5px_var(--color-obsidian)] has-focus-visible:outline-2 has-focus-visible:outline-offset-2", refusal ? "bg-studio text-muted" : "cursor-pointer hover:shadow-[inset_0_0_0_1.5px_var(--color-obsidian)]")}>
              <input type="radio" name="goodie" value={g.id} checked={goodieId === g.id && !refusal} disabled={Boolean(refusal)} onChange={() => change(() => { setGoodieId(g.id); setWanted(1); })} className="size-5 shrink-0 accent-obsidian" />
              <span className="min-w-0 flex-1"><span className="block font-medium">{g.name}</span><span className="block text-sm text-muted">{had} of {g.maxPerParticipant} received</span></span>
              <span className="text-right text-sm">{refusal ?? `${formatNumber(g.remaining)} in stock`}</span>
            </label>
          ))}
        </div>
        {chosen && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
            <div role="group" aria-label="Quantity" className="flex items-center gap-2">
              <span className="mr-2 font-medium">Quantity</span>
              <IconButton label="One fewer" className="bg-studio disabled:opacity-30" disabled={quantity <= 1} onClick={() => change(() => setWanted(quantity - 1))}><Minus size={18} /></IconButton>
              <output className="w-10 text-center text-xl font-semibold tabular-nums">{quantity}</output>
              <IconButton label="One more" className="bg-studio disabled:opacity-30" disabled={quantity >= chosen.allowed} onClick={() => change(() => setWanted(quantity + 1))}><Plus size={18} /></IconButton>
            </div>
            <p className="text-sm text-muted">{formatNumber(chosen.goodie.remaining - quantity)} left in stock afterwards</p>
          </div>
        )}
      </fieldset>
      <FormError>{issue.error ? messageOf(issue.error) : undefined}</FormError>
      <Button size="lg" className="mt-6 w-full" disabled={!chosen} pending={issue.isPending && "Issuing"} onClick={send}>{chosen ? `Issue ${quantity} × ${chosen.goodie.name}` : "Issue goodie"}</Button>

      {theirs.length > 0 && (
        <section className="mt-8">
          <h3 className="mb-2 font-medium">Already given to {p.name}</h3>
          <ul className="border-t border-line">
            {theirs.map((d) => <li key={d.id} className="flex justify-between gap-4 border-b border-line py-2.5"><span>{d.quantity} × {d.goodieName}</span><span className="text-right text-sm text-muted">{formatDateTime(d.issuedAt)}, by {d.issuedBy}</span></li>)}
          </ul>
        </section>
      )}
    </div>
  );
}

export function DistributionForm({ eventId }: { eventId: string }) {
  const [participant, setParticipant] = useState<Participant>();
  const goodies = useGoodies(eventId);
  const distributions = useDistributions(eventId);
  return (
    <Card title="Issue goodies">
      {!participant ? <ParticipantSearch eventId={eventId} onSelect={setParticipant} /> : (
        <Loaded query={goodies}>
          {(items) => (
            // Issuing waits for this list too: without it nobody can tell what was already given.
            <Loaded query={distributions}>
              {(all) => <IssueTo participant={participant} goodies={items} theirs={all.filter((d) => d.participantId === participant.id)} onDone={() => setParticipant(undefined)} />}
            </Loaded>
          )}
        </Loaded>
      )}
    </Card>
  );
}
