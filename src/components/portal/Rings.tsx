import type { CSSProperties } from "react";
import { cx } from "@/lib/utils/cx";

/** Broken rings spreading from a point. They turn against each other as the page scrolls, and when what holds them is pointed at. Worked out once, and rounded so server and browser agree. */
const rings = Array.from({ length: 13 }, (_, k) => {
  const r = 9 + 7.4 * k;
  const at = (a: number) => `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
  const pieces = 3 + (k % 3);
  return {
    way: { "--way": `${(k % 2 ? -1 : 1) * (40 + ((k * 47) % 80))}deg` } as CSSProperties,
    opacity: (0.72 - (0.56 * k) / 12).toFixed(2),
    d: Array.from({ length: pieces }, (_, i) => {
      const start = k * 1.9 + (i * 2 * Math.PI) / pieces;
      const sweep = (2 * Math.PI) / pieces - 0.1 - 0.16 * ((k * 0.37 + i * 0.61) % 1);
      return `M${at(start)}A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${at(start + sweep)}`;
    }).join(""),
  };
});

export function Rings({ className }: { className?: string }) {
  return (
    <svg viewBox="-100 -100 200 200" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" className={cx("rings pointer-events-none absolute max-w-none", className)}>
      {rings.map((ring) => <path key={ring.d} d={ring.d} opacity={ring.opacity} style={ring.way} />)}
    </svg>
  );
}
