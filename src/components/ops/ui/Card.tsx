import type { ReactNode } from "react";
import { cx } from "@/lib/utils/cx";

export function Card({ title, note, action, children, className, flush }: { title?: string; note?: string; action?: ReactNode; children: ReactNode; className?: string; flush?: boolean }) {
  return (
    <section className={cx("min-w-0 overflow-hidden rounded-card bg-white", className)}>
      {title && (
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-6 pt-5">
          <div>
            <h2 className="text-lg font-semibold">{title}</h2>
            {note && <p className="text-sm text-muted">{note}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={flush ? "pt-3" : "p-6"}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, lead, children }: { title: string; lead?: ReactNode; children?: ReactNode }) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-5">
      <div className="min-w-0">
        <h1 className="display text-[clamp(1.9rem,3.2vw,2.9rem)]">{title}</h1>
        {lead && <p className="mt-3 max-w-[60ch] text-muted">{lead}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-3">{children}</div>}
    </header>
  );
}
