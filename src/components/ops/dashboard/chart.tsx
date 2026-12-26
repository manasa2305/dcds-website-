import type { ReactNode } from "react";

/** Two greys far enough apart in lightness to be told apart by anyone. Same meaning in every chart. */
export const ink = { main: "#050505", rest: "#8a8a8a", grid: "#e9e9e9", text: "#595959" };
export const axis = { tick: { fill: ink.text, fontSize: 13 }, tickLine: false as const, axisLine: false as const };

export function ChartTip({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-field bg-obsidian px-3.5 py-2.5 text-sm text-white">
      <p className="font-medium">{title}</p>
      <div className="text-silver">{children}</div>
    </div>
  );
}

/** The same figures in words, for anyone the drawing doesn't serve. */
export function ChartTable({ caption, titles, rows }: { caption: string; titles: string[]; rows: (string | number)[][] }) {
  return (
    <details className="mt-3 text-sm">
      <summary className="link w-fit py-1 text-muted">Show as a table</summary>
      <div className="mt-2 max-h-56 overflow-y-auto">
        <table className="w-full text-left tabular-nums">
          <caption className="sr-only">{caption}</caption>
          <thead><tr>{titles.map((title) => <th key={title} scope="col" className="border-b border-line py-1.5 pr-4 font-medium">{title}</th>)}</tr></thead>
          <tbody>{rows.map((row) => <tr key={row[0]}>{row.map((cell, i) => <td key={i} className="border-b border-line py-1.5 pr-4">{cell}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  );
}
