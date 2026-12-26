import { MARK_VIEWBOX, PAD, STROKE, fingerprint, lengthOf, toPath } from "@/lib/mark";

/** Every line of the logo and the stretch of the whole it covers, from 0 to 1, working outwards from the core. */
const lines = (() => {
  const ridges = fingerprint();
  const total = ridges.reduce((sum, { points }) => sum + lengthOf(points), 0);
  let from = 0;
  return ridges.map(({ points, pad }) => {
    const share = lengthOf(points) / total;
    const [x, y] = points[points.length - 1];
    const line = { d: toPath(points, 90), from, share, pad: pad && { cx: x.toFixed(3), cy: (-y).toFixed(3), r: (STROKE * PAD).toFixed(3), fill: "currentColor", stroke: "none" } };
    from += share;
    return line;
  });
})();

/** The DSCS fingerprint, filled from the core outwards as `value` goes from 0 to 1. */
export function FilledPrint({ value, className }: { value: number; className?: string }) {
  return (
    <svg viewBox={MARK_VIEWBOX} className={className} aria-hidden fill="none" stroke="currentColor" strokeWidth={STROKE.toFixed(4)} strokeLinecap="round" strokeLinejoin="round">
      {/* The faint whole. One opacity for the group, so lines that overlap don't show it. */}
      {value < 1 && (
        <g opacity={0.24}>
          {lines.map(({ d, pad }) => <g key={d}><path d={d} />{pad && <circle {...pad} />}</g>)}
        </g>
      )}
      {lines.map(({ d, from, share, pad }) => {
        const filled = Math.min(1, Math.max(0, (value - from) / share));
        return (
          <g key={d}>
            {/* An empty line would still show its round cap as a dot. */}
            <path d={d} pathLength={1} strokeDasharray="1 2" strokeDashoffset={(1 - filled).toFixed(4)} opacity={filled ? 1 : 0} className="print-line" />
            {pad && filled === 1 && <circle {...pad} />}
          </g>
        );
      })}
    </svg>
  );
}
