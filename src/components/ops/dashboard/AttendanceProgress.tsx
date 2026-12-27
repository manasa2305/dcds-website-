import { formatNumber, percent } from "@/lib/utils/format";
import { FilledPrint } from "../brand/FilledPrint";

/** Attendance as the society's fingerprint: the more people arrive, the more of it is drawn. */
export function AttendanceProgress({ present, total, several }: { present: number; total: number; several?: boolean }) {
  const share = percent(present, total);
  return (
    <section aria-label="Attendance" className="flex h-full items-center gap-6 overflow-hidden rounded-card bg-obsidian p-6 text-white sm:gap-8 sm:p-8">
      <FilledPrint value={total ? present / total : 0} className="h-48 w-auto shrink-0 sm:h-60" />
      <div className="min-w-0">
        <p className="figure text-[clamp(3rem,5.2vw,4.75rem)]">{share}%</p>
        <p className="mt-2 text-lg">attendance</p>
        <dl className="mt-6 space-y-1 text-silver">
          <div className="flex gap-2"><dd className="min-w-10 font-semibold text-white tabular-nums">{formatNumber(present)}</dd><dt>{several ? "came at least once" : "present"}</dt></div>
          <div className="flex gap-2"><dd className="min-w-10 font-semibold text-white tabular-nums">{formatNumber(total - present)}</dd><dt>{several ? "haven't come yet" : "absent"}</dt></div>
        </dl>
      </div>
    </section>
  );
}
