"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatIDR, formatNumber } from "@/lib/format";

export interface RankedDatum {
  label: string;
  value: number;
}

export type RankedValueFormat = "number" | "idr" | "pct";

function fmtValue(v: number, f: RankedValueFormat): string {
  if (f === "idr") return formatIDR(v);
  if (f === "pct") return `${v.toFixed(1)}%`;
  return formatNumber(v);
}

function RankedTooltip({
  active,
  payload,
  label,
  valueFormat,
}: {
  active?: boolean;
  payload?: { value?: number }[];
  label?: string;
  valueFormat: RankedValueFormat;
}) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-md border border-border bg-popover p-2.5 text-xs shadow-md">
      <p className="font-medium text-popover-foreground">{label}</p>
      <p className="text-muted-foreground">{fmtValue(payload[0]?.value ?? 0, valueFormat)}</p>
    </div>
  );
}

/**
 * Horizontal ranked bars (one per category). Height grows with the row count so
 * labels never crowd. Used for top markets, booking sources and room types.
 */
export function RankedBarChart({
  data,
  valueFormat = "number",
  color = "#0F4C5C",
  labelWidth = 130,
  barSize = 16,
}: {
  data: RankedDatum[];
  valueFormat?: RankedValueFormat;
  color?: string;
  labelWidth?: number;
  barSize?: number;
}) {
  const height = Math.max(160, data.length * (barSize + 12) + 24);
  const axisFmt = valueFormat === "idr" ? (v: number) => formatIDR(v) : valueFormat === "pct" ? (v: number) => `${v}%` : (v: number) => formatNumber(v);
  return (
    <div style={{ height }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 8 }}>
          <CartesianGrid horizontal={false} strokeDasharray="3 3" stroke="hsl(var(--border))" />
          <XAxis
            type="number"
            tickFormatter={(v: number) => axisFmt(v)}
            tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
            tickLine={false}
            axisLine={false}
            minTickGap={24}
          />
          <YAxis
            type="category"
            dataKey="label"
            width={labelWidth}
            tick={{ fontSize: 11, fill: "hsl(var(--foreground))" }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip content={<RankedTooltip valueFormat={valueFormat} />} cursor={{ fill: "hsl(var(--muted))", opacity: 0.4 }} />
          <Bar dataKey="value" fill={color} radius={[0, 3, 3, 0]} maxBarSize={barSize}>
            {data.map((_, i) => (
              <Cell key={i} fill={color} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
