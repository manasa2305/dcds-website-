import { formatNumber } from "@/lib/utils/format";

/** Figures side by side in one card, with the number leading and its label under it. */
export function StatStrip({ stats }: { stats: { label: string; value: number | string; note?: string }[] }) {
  return (
    <dl className="flex flex-wrap gap-px overflow-hidden rounded-card bg-line">
      {stats.map(({ label, value, note }) => (
        <div key={label} className="flex flex-1 basis-[9.5rem] flex-col-reverse justify-end bg-white px-6 py-5">
          <dt className="mt-1.5 text-muted">{label}{note && <span className="block text-sm">{note}</span>}</dt>
          <dd className="figure text-[2rem]">{typeof value === "number" ? formatNumber(value) : value}</dd>
        </div>
      ))}
    </dl>
  );
}
