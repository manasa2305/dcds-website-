"use client";

import { Pencil, Trash2 } from "lucide-react";
import { useDistributions } from "@/lib/hooks/queries";
import { formatDateTime } from "@/lib/utils/format";
import { isSeveral, sessionsOf } from "@/lib/utils/sessions";
import type { OpsEvent, Participant } from "@/types";
import { AttendanceStatus, methodLabel, SessionList } from "../attendance/AttendanceStatus";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Modal } from "../ui/Modal";
import { Loaded } from "../ui/States";

export function ParticipantDetails({ participant: p, event, onClose, onEdit, onDelete }: {
  participant: Participant;
  event: OpsEvent;
  onClose: () => void;
  /** Given only to people who may change participants. */
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  const distributions = useDistributions(p.eventId);
  const several = isSeveral(event);
  const heading = "mb-3 text-lg font-semibold";
  return (
    <Modal title="Participant" onClose={onClose} side>
      <div className="space-y-9">
        <div>
          <h3 className="display text-3xl">{p.name}</h3>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <AttendanceStatus present={Boolean(p.attendance)} />
            {p.attendance && !several && <span className="text-sm text-muted">{formatDateTime(p.attendance.checkedInAt)}, {methodLabel[p.attendance.method]}, by {p.attendance.checkedInBy}</span>}
          </div>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 [overflow-wrap:anywhere]">
          {[["Participant ID", p.code], ["Registration number", p.registrationNumber], ["Email", p.email], ["Phone", p.phone], ["College", p.college], ...(p.details ?? []).map((d) => [d.label, d.value])].map(([term, value]) => (
            <div key={term} className="contents"><dt className="text-muted">{term}</dt><dd>{value}</dd></div>
          ))}
        </dl>
        {several && (
          <section>
            <h3 className={heading}>Attendance</h3>
            <SessionList sessions={sessionsOf(event)} checkIns={p.checkIns} />
          </section>
        )}
        <Loaded query={distributions} rows={3}>
          {(all) => {
            const theirs = all.filter((d) => d.participantId === p.id);
            const totals = new Map<string, { name: string; quantity: number }>();
            for (const d of theirs) totals.set(d.goodieId, { name: d.goodieName, quantity: (totals.get(d.goodieId)?.quantity ?? 0) + d.quantity });
            return (
              <>
                <section>
                  <h3 className={heading}>Goodies received</h3>
                  {totals.size ? <ul className="flex flex-wrap gap-2">{[...totals].map(([id, g]) => <li key={id}><Badge>{g.quantity} × {g.name}</Badge></li>)}</ul> : <p className="text-muted">Nothing yet.</p>}
                </section>
                {theirs.length > 0 && (
                  <section>
                    <h3 className={heading}>Distribution history</h3>
                    <ul className="border-t border-line">
                      {theirs.map((d) => (
                        <li key={d.id} className="flex justify-between gap-4 border-b border-line py-2.5">
                          <span>{d.quantity} × {d.goodieName}<span className="block text-sm text-muted">by {d.issuedBy}</span></span>
                          <time dateTime={d.issuedAt} className="shrink-0 text-sm text-muted">{formatDateTime(d.issuedAt)}</time>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            );
          }}
        </Loaded>
        {(onEdit || onDelete) && (
          <div className="flex flex-wrap gap-3 border-t border-line pt-6">
            {onEdit && <Button variant="secondary" onClick={onEdit}><Pencil size={17} aria-hidden />Edit</Button>}
            {onDelete && <Button variant="quiet" onClick={onDelete}><Trash2 size={17} aria-hidden />Delete</Button>}
          </div>
        )}
      </div>
    </Modal>
  );
}
