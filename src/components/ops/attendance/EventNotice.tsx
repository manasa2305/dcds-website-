import { TriangleAlert } from "lucide-react";
import type { OpsEvent } from "@/types";
import { statusLabel } from "../events/EventStatusBadge";

/** Working on last week's event by mistake is easy at a busy desk, so say so before anything is recorded. */
export function EventNotice({ event }: { event: OpsEvent }) {
  if (event.status === "LIVE") return null;
  return (
    <p className="mb-4 flex items-start gap-3 rounded-card border-[1.5px] border-obsidian bg-white px-5 py-3.5">
      <TriangleAlert size={20} className="mt-0.5 shrink-0" aria-hidden />
      <span><strong className="font-semibold">{event.name} is not in progress</strong> (status: {statusLabel(event.status).toLowerCase()}). Check that this is the event you mean.</span>
    </p>
  );
}
