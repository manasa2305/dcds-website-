import type { ReactNode } from "react";
import { formatDateTime } from "@/lib/utils/format";
import { Card } from "../ui/Card";
import { Empty } from "../ui/States";

export type RecentItem = { id: string; title: string; detail: string; at: string };

/** A short list of the latest things, newest first. */
export function RecentActivity({ title, items, empty, action }: { title: string; items: RecentItem[]; empty: string; action?: ReactNode }) {
  return (
    <Card title={title} action={action} flush className="h-full">
      {items.length === 0 ? <Empty title={empty} /> : (
        <ul className="pb-2">
          {items.map((item) => (
            <li key={item.id} className="flex items-baseline justify-between gap-4 border-b border-line px-6 py-3 last:border-0">
              <div className="min-w-0">
                <p className="truncate font-medium">{item.title}</p>
                <p className="truncate text-sm text-muted">{item.detail}</p>
              </div>
              <time dateTime={item.at} className="shrink-0 text-sm text-muted">{formatDateTime(item.at)}</time>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
