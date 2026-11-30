"use client";

import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

const TEAL = "#0F4C5C";

// Device-type → colour (ua-parser types; "desktop" is our fallback).
const DEVICE_COLORS: Record<string, string> = {
  mobile: "#0F4C5C",
  desktop: "#1B6E80",
  tablet: "#C9A227",
  console: "#9E7F1B",
  smarttv: "#DDBE5A",
  wearable: "#5FB7CC",
  embedded: "#64748b",
  xr: "#8B7BB8",
};

const deviceColor = (label: string) => DEVICE_COLORS[label.toLowerCase()] ?? "#94a3b8";

function TimeTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { value?: number }[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-md border border-border bg-popover p-2 text-xs shadow-md">
      <p className="font-medium text-popover-foreground">{label}</p>
      <p className="text-muted-foreground">{payload[0]?.value ?? 0} scans</p>
    </div>
  );
}

/** Daily real-scan counts over the last 30 days. */
export function QrScansOverTime({ data }: { data: { date: string; count: number }[] }) {
  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
          <XAxis
            dataKey="date"
            tickFormatter={(d: string) => d.slice(5)}
            tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
            tickLine={false}
            axisLine={false}
            interval={4}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
            tickLine={false}
            axisLine={false}
            width={28}
          />
          <Tooltip cursor={{ fill: "hsl(var(--accent))" }} content={<TimeTooltip />} />
          <Bar dataKey="count" fill={TEAL} radius={[3, 3, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Device-type split as a donut with an inline legend. */
export function QrDeviceDonut({ data }: { data: { label: string; count: number }[] }) {
  const total = data.reduce((s, d) => s + d.count, 0);
  return (
    <div className="flex items-center gap-4">
      <div className="h-44 w-44 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="count"
              nameKey="label"
              innerRadius={46}
              outerRadius={74}
              paddingAngle={2}
              strokeWidth={0}
            >
              {data.map((d) => (
                <Cell key={d.label} fill={deviceColor(d.label)} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
      </div>
      <ul className="min-w-0 flex-1 space-y-1.5 text-sm">
        {data.map((d) => (
          <li key={d.label} className="flex items-center gap-2">
            <span
              className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: deviceColor(d.label) }}
              aria-hidden
            />
            <span className="capitalize text-foreground">{d.label}</span>
            <span className="ml-auto tabular-nums text-muted-foreground">
              {d.count}
              {total > 0 && (
                <span className="ml-1 text-xs">({Math.round((d.count / total) * 100)}%)</span>
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
