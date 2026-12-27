"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatTime, indiaDay, formatDateTime } from "@/lib/utils/format";
import type { DashboardStats } from "@/types";
import { Card } from "../ui/Card";
import { Empty } from "../ui/States";
import { ChartTable, ChartTip, axis, ink } from "./chart";

/** People checked in so far, through the event. */
export function AttendanceChart({ points }: { points: DashboardStats["checkInsOverTime"] }) {
  const first = points[0];
  const last = points[points.length - 1];
  const sameDay = first && last && indiaDay(first.at) === indiaDay(last.at);
  const label = (at: string) => (sameDay ? formatTime(at) : formatDateTime(at));
  const data = points.map(({ at, count }, i) => ({ at, label: label(at), count, total: points.slice(0, i + 1).reduce((sum, p) => sum + p.count, 0) }));

  return (
    <Card title={sameDay ? "Check-ins through the day" : "Check-ins over the days"} note="Running total" className="h-full">
      {data.length === 0 ? (
        <Empty className="my-2 ml-0" title="Nobody has checked in yet.">The line starts with the first check-in.</Empty>
      ) : (
        <>
          <div className="h-56" role="img" aria-label={`Running total of check-ins, reaching ${data[data.length - 1]?.total}. The figures are in the table below.`}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }} accessibilityLayer={false}>
                <CartesianGrid vertical={false} stroke={ink.grid} />
                <XAxis dataKey="label" {...axis} minTickGap={36} tickMargin={8} />
                <YAxis {...axis} allowDecimals={false} width={48} />
                <Tooltip
                  cursor={{ stroke: ink.rest }}
                  content={({ active, payload }) => {
                    const point = payload?.[0]?.payload as (typeof data)[number] | undefined;
                    return active && point ? <ChartTip title={point.label}>{point.total} in total, {point.count} in this interval</ChartTip> : null;
                  }}
                />
                <Area
                  dataKey="total" type="monotone" stroke={ink.main} strokeWidth={2} fill={ink.main} fillOpacity={0.08} isAnimationActive={false}
                  // A single point has no line to show it.
                  dot={data.length === 1 ? { r: 4, fill: ink.main } : false}
                  activeDot={{ r: 5, fill: ink.main, stroke: "#fff", strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <ChartTable caption="Check-ins by time" titles={["Time", "Checked in", "Running total"]} rows={data.map((d) => [d.label, d.count, d.total])} />
        </>
      )}
    </Card>
  );
}
