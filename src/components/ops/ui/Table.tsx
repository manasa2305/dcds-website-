"use client";

import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { cx } from "@/lib/utils/cx";
import { formatNumber } from "@/lib/utils/format";
import { IconButton } from "./Button";

export type Column<T> = {
  title: string;
  cell: (row: T) => ReactNode;
  /** Makes the column sortable. */
  sort?: (row: T) => string | number;
  /** The heading of the row when it is shown as a block on a phone. */
  lead?: boolean;
  numeric?: boolean;
  /** Left out between phone and full desktop widths, where space is short. */
  spare?: boolean;
};

const collator = new Intl.Collator("en-IN", { numeric: true, sensitivity: "base" });
const compare = (a: string | number, b: string | number) => (typeof a === "number" && typeof b === "number" ? a - b : collator.compare(String(a), String(b)));

/** Sorted and split into pages here, so only one page of a long list is ever drawn. */
export function Table<T>({ caption, columns, rows, rowKey, pageSize = 25, empty }: {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  pageSize?: number;
  empty: ReactNode;
}) {
  const [order, setOrder] = useState<{ title: string; down: boolean }>();
  const [wanted, setPage] = useState(0);

  const sorted = useMemo(() => {
    const by = columns.find((column) => column.title === order?.title)?.sort;
    if (!by) return rows;
    const way = order?.down ? -1 : 1;
    return [...rows].sort((a, b) => way * compare(by(a), by(b)));
  }, [rows, columns, order]);

  if (!rows.length) return empty;

  const pages = Math.ceil(sorted.length / pageSize);
  // A filter can leave fewer pages than the one being looked at.
  const page = Math.min(wanted, pages - 1);
  const from = page * pageSize;
  const shown = sorted.slice(from, from + pageSize);

  return (
    <>
      <div className="overflow-x-auto">
        <table className="stack-table w-full text-left text-[0.95rem]">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="border-b border-line text-sm text-muted">
              {columns.map(({ title, sort, numeric, spare }) => {
                const active = order?.title === title;
                const Arrow = !active ? ChevronsUpDown : order.down ? ArrowDown : ArrowUp;
                return (
                  <th
                    key={title}
                    scope="col"
                    aria-sort={active ? (order.down ? "descending" : "ascending") : undefined}
                    className={cx("px-2.5 py-2 text-left font-medium first:pl-6 last:pr-6", numeric && "text-right", spare && "md:max-[89rem]:hidden")}
                  >
                    {sort ? (
                      <button
                        type="button"
                        onClick={() => { setOrder({ title, down: active && !order.down }); setPage(0); }}
                        className={cx("inline-flex min-h-8 items-center gap-1 text-left hover:text-obsidian", active && "text-obsidian")}
                      >
                        {title}
                        <Arrow size={14} aria-hidden className="shrink-0" />
                      </button>
                    ) : title === "Actions" ? <span className="sr-only">{title}</span> : title}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => (
              <tr key={rowKey(row)} className="border-b border-line transition-colors last:border-0 md:hover:bg-studio">
                {columns.map(({ title, cell, lead, numeric, spare }) => (
                  <td
                    key={title}
                    data-label={title === "Actions" ? "" : title}
                    data-lead={lead || undefined}
                    className={cx("md:px-2.5 md:py-3 md:first:pl-6 md:last:pr-6", numeric && "tabular-nums md:text-right", spare && "md:max-[89rem]:hidden")}
                  >
                    {cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav aria-label={`${caption}, pages`} className="flex items-center justify-between gap-4 border-t border-line py-2 pr-3 pl-6 text-sm">
          <p aria-live="polite" className="text-muted tabular-nums">
            {formatNumber(from + 1)} to {formatNumber(from + shown.length)} of {formatNumber(sorted.length)}
          </p>
          <div className="flex">
            <IconButton label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)} className="disabled:opacity-30"><ChevronLeft size={20} /></IconButton>
            <IconButton label="Next page" disabled={page === pages - 1} onClick={() => setPage(page + 1)} className="disabled:opacity-30"><ChevronRight size={20} /></IconButton>
          </div>
        </nav>
      )}
    </>
  );
}
