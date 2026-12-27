import type { EventStatus } from "@/types";
import { Badge } from "../ui/Badge";

const looks = {
  DRAFT: ["outline", "Draft"],
  UPCOMING: ["strong", "Upcoming"],
  LIVE: ["solid", "In progress"],
  COMPLETED: ["soft", "Completed"],
  CANCELLED: ["outline", "Cancelled"],
} as const;

export const statusLabel = (status: EventStatus) => looks[status][1];
export const statusOptions = [["AUTO", "Automatic, by date and time"], ...(Object.keys(looks) as EventStatus[]).map((status) => [status, looks[status][1]] as const)] as const;

export function EventStatusBadge({ status }: { status: EventStatus }) {
  const [tone, label] = looks[status];
  return (
    <Badge tone={tone}>
      {status === "LIVE" && <span aria-hidden className="size-2 rounded-full bg-white" />}
      {status === "CANCELLED" ? <s>{label}</s> : label}
    </Badge>
  );
}
