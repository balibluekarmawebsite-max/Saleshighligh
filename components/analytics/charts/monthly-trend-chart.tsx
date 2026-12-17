"use client";

import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Label,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatIDR, formatIDRCompact } from "@/lib/format";

export interface MonthlyTrendDatum {
  label: string;
  roomRevenue: number;
  /** Occupancy as a percentage (0–100+), or null for a month with no data. */
  occupancy: number | null;
}

function TrendTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { name?: string; value?: number; color?: string; dataKey?: string }[];
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-md border border-border bg-popover p-3 text-xs shadow-md">
      <p className="mb-1 font-medium text-popover-foreground">{label}</p>
      {payload.map((e) => (
        <div key={e.dataKey} className="flex items-center gap-2">
          <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: e.color }} aria-hidden />
          <span className="text-muted-foreground">{e.name}</span>
          <span className="ml-auto font-medium text-popover-foreground">
            {typeof e.value === "number"
              ? e.dataKey === "occupancy"
                ? `${e.value.toFixed(1)}%`
                : formatIDR(e.value)
              : "—"}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Room revenue (bars, left/IDR) and occupancy (line, right/%) by month. */
export function MonthlyTrendChart({ data }: { data: MonthlyTrendDatum[] }) {
  const tickInterval = data.length > 16 ? Math.floor(data.length / 12) : 0;
  return (
    <div className="h-80 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 16, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
            tickLine={false}
            axisLine={{ stroke: "hsl(var(--border))" }}
            interval={tickInterval}
            angle={-30}
            textAnchor="end"
            height={48}
          />
          <YAxis
            yAxisId="rev"
            tickFormatter={(v: number) => formatIDRCompact(v)}
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            tickLine={false}
            axisLine={false}
            width={72}
          />
          <YAxis
            yAxisId="occ"
            orientation="right"
            domain={[0, "auto"]}
            tickFormatter={(v: number) => `${v}%`}
            tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
            tickLine={false}
            axisLine={false}
            width={44}
          >
            <Label
              value="Occupancy"
              angle={90}
              position="insideRight"
              style={{ fontSize: 11, fill: "hsl(var(--muted-foreground))", textAnchor: "middle" }}
            />
          </YAxis>
          <Tooltip content={<TrendTooltip />} cursor={{ fill: "hsl(var(--muted))", opacity: 0.4 }} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 11, paddingTop: 4 }} />
          <Bar yAxisId="rev" dataKey="roomRevenue" name="Room revenue" fill="#0F4C5C" radius={[3, 3, 0, 0]} maxBarSize={36} />
          <Line yAxisId="occ" dataKey="occupancy" name="Occupancy" stroke="#C9A227" strokeWidth={2} dot={{ r: 3 }} connectNulls />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
