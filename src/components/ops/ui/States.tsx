import type { ReactNode } from "react";
import { messageOf } from "@/lib/api";
import { cx } from "@/lib/utils/cx";
import { Button } from "./Button";

export function Empty({ title, children, action, picture, className }: { title: string; children?: ReactNode; action?: ReactNode; /** For pages with nothing else on them. */ picture?: ReactNode; className?: string }) {
  return (
    <div className={cx("m-6", Boolean(picture) && "flex flex-wrap items-center gap-x-8 gap-y-4", className)}>
      {picture && <div className="size-36 shrink-0 sm:size-44">{picture}</div>}
      <div className="max-w-[60ch] border-l-2 border-current py-1 pl-5">
        <p className="text-lg font-medium">{title}</p>
        {children && <div className="mt-1 text-muted">{children}</div>}
        {action && <div className="mt-4">{action}</div>}
      </div>
    </div>
  );
}

export function Failed({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <div role="alert">
      <Empty title="This couldn't be loaded." action={<Button variant="secondary" size="sm" onClick={retry}>Try again</Button>}>
        {messageOf(error)}
      </Empty>
    </div>
  );
}

export function Loading({ rows = 5, label = "Loading" }: { rows?: number; label?: string }) {
  return (
    <div role="status" className="space-y-4 p-6">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => <div key={i} className="placeholder h-6" style={{ width: `${95 - ((i * 17) % 40)}%` }} />)}
    </div>
  );
}

type Answer<T> = { data: T | undefined; error: unknown; refetch: () => unknown };

/** Shows an answer once it is there, and otherwise that it is on its way or why it isn't. */
export function Loaded<T>({ query, rows, children }: { query: Answer<T>; rows?: number; children: (data: T) => ReactNode }) {
  if (query.data !== undefined) return children(query.data);
  return query.error ? <Failed error={query.error} retry={() => void query.refetch()} /> : <Loading rows={rows} />;
}
