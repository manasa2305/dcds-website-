import { LETTERS, MARK_VIEWBOX, PAD, SMALL_STROKE, fingerprint, toPath, wordBox } from "@/lib/mark";

const ridges = fingerprint({ small: true }).map(({ points, pad }) => ({ d: toPath(points, 48), end: pad ? points[points.length - 1] : null }));

/** The small form of the DSCS logo, in the current text colour. */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox={MARK_VIEWBOX} className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth={SMALL_STROKE.toFixed(4)} strokeLinecap="round" strokeLinejoin="round">
      {ridges.map(({ d, end }) => (
        <g key={d}>
          <path d={d} />
          {end && <circle cx={end[0].toFixed(3)} cy={(-end[1]).toFixed(3)} r={(SMALL_STROKE * PAD).toFixed(3)} fill="currentColor" stroke="none" />}
        </g>
      ))}
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <svg viewBox={wordBox(58, 6.4)} className={className} role="img" aria-label="DSCS" fill="none" stroke="currentColor" strokeWidth={6.4}>
      {LETTERS.map((d, i) => (
        <path key={i} d={d} transform={`translate(${58 * i} 0)`} />
      ))}
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-3">
      <Mark className="h-10 w-auto" />
      <span>
        <Wordmark className="h-[0.95rem] w-auto" />
        <span className="mt-1.5 block text-sm leading-none text-silver">EventOps</span>
      </span>
    </span>
  );
}
