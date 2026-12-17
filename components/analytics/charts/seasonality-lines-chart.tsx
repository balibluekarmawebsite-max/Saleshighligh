"use client";

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

export interface SeasonalitySeries {
  year: number;
  /** 12 occupancy percentages (Jan–Dec), null where a month has no data. */
  values: (number | null)[];
}

const COLORS = ["#0F4C5C", "#C9A227", "#1B6E80", "#DDBE5A", "#64748B", "#0A3642"];

function SeasonTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { name?: string; value?: number; color?: string }[];
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-md border border-border bg-popover p-3 text-xs shadow-md">
      <p className="mb-1 font-medium text-popover-foreground">{label}</p>
      {payload.map((e) => (
        <div key={e.name} className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: e.color }} aria-hidden />
          <span className="text-muted-foreground">{e.name}</span>
          <span className="ml-auto font-medium text-popover-foreground">
            {typeof e.value === "number" ? `${e.value.toFixed(0)}%` : "—"}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Occupancy by calendar month, one line per year. */
export function SeasonalityLinesChart({
  months,
  series,
}: {
  months: string[];
  series: SeasonalitySeries[];
}) {
  const data = months.map((month, i) => {
    const row: Record<string, string | number | null> = { month };
    for (const s of series) row[String(s.year)] = s.values[i] ?? null;
    return row;
  });

  return (
    <div className="h-80 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 16, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
          <XAxis
            dataKey="month"
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            tickLine={false}
            axisLine={{ stroke: "hsl(var(--border))" }}
          />
          <YAxis
            domain={[0, "auto"]}
            tickFormatter={(v: number) => `${v}%`}
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            tickLine={false}
            axisLine={false}
            width={44}
          />
          <Tooltip content={<SeasonTooltip />} cursor={{ stroke: "hsl(var(--border))" }} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
          {series.map((s, i) => (
            <Line
              key={s.year}
              dataKey={String(s.year)}
              name={String(s.year)}
              stroke={COLORS[i % COLORS.length]}
              strokeWidth={2}
              dot={{ r: 2 }}
              connectNulls
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
