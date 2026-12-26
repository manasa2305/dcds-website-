"use client";

import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatNumber, percent } from "@/lib/utils/format";
import type { DashboardStats } from "@/types";
import { Card } from "../ui/Card";
import { Empty } from "../ui/States";
import { ChartTable, ChartTip, axis, ink } from "./chart";

export function DistributionChart({ goodies }: { goodies: DashboardStats["goodies"] }) {
  return (
    <Card title="Goodies" note="Handed out and still in stock" className="h-full">
      {goodies.length === 0 ? (
        <Empty className="my-2 ml-0" title="There are no goodies for this event yet." />
      ) : (
        <>
          <ul className="mb-3 flex gap-5 text-sm">
            {[["Distributed", ink.main], ["Remaining", ink.rest]].map(([name, fill]) => (
              <li key={name} className="flex items-center gap-2"><span className="size-3 rounded-[3px]" style={{ background: fill }} />{name}</li>
            ))}
          </ul>
          <div role="img" aria-label="Distributed and remaining stock of each item. The figures are in the table below." style={{ height: goodies.length * 46 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={goodies} layout="vertical" margin={{ top: 0, right: 40, bottom: 0, left: 0 }} barSize={18} accessibilityLayer={false}>
                <XAxis type="number" hide />
                <YAxis type="category" dataKey="name" {...axis} width={88} tick={{ fill: ink.main, fontSize: 14 }} />
                <Tooltip
                  cursor={{ fill: ink.grid, opacity: 0.6 }}
                  content={({ active, payload }) => {
                    const g = payload?.[0]?.payload as (typeof goodies)[number] | undefined;
                    return active && g ? (
                      <ChartTip title={g.name}>
                        {formatNumber(g.distributed)} distributed ({percent(g.distributed, g.distributed + g.remaining)}%), {formatNumber(g.remaining)} remaining
                      </ChartTip>
                    ) : null;
                  }}
                />
                <Bar dataKey="distributed" stackId="stock" fill={ink.main} stroke="#fff" strokeWidth={2} isAnimationActive={false} />
                <Bar dataKey="remaining" stackId="stock" fill={ink.rest} stroke="#fff" strokeWidth={2} radius={[0, 4, 4, 0]} isAnimationActive={false}>
                  <LabelList dataKey="remaining" position="right" fill={ink.text} fontSize={13} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
          <ChartTable caption="Stock of each item" titles={["Item", "Distributed", "Remaining"]} rows={goodies.map((g) => [g.name, g.distributed, g.remaining])} />
        </>
      )}
    </Card>
  );
}
