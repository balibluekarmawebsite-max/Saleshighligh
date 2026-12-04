"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Info, PencilLine } from "lucide-react";

import {
  buildBudgetView,
  recentMonths,
  type AdsActual,
  type BudgetGroup,
  type BudgetPlanRow,
} from "@/lib/marketing-os/budget";
import { formatIDRCompact } from "@/lib/format";
import { cn } from "@/lib/utils";

const MON = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
function monthLabel(m: string): string {
  const [y, mo] = m.split("-");
  return `${MON[Number(mo) - 1] ?? mo} ${String(y).slice(2)}`;
}

function Kpi({
  label,
  value,
  sub,
  tone = "default",
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "default" | "good" | "warn";
}) {
  return (
    <div className="rounded-card border border-glass-border bg-glass-strong p-4 shadow-soft backdrop-blur">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p
        className={cn(
          "mt-1 text-xl font-semibold",
          tone === "warn"
            ? "text-variance-negative"
            : tone === "good"
              ? "text-variance-positive"
              : "text-foreground",
        )}
      >
        {value}
      </p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );
}

function Breakdown({ title, rows }: { title: string; rows: BudgetGroup[] }) {
  return (
    <div className="rounded-card border border-glass-border bg-glass-strong p-5 shadow-soft backdrop-blur">
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {rows.length === 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">
          No data this month.
        </p>
      ) : (
        <div className="mt-3 space-y-3">
          {rows.map((r) => {
            const fill =
              r.planned > 0
                ? Math.min(r.actual / r.planned, 1) * 100
                : r.actual > 0
                  ? 100
                  : 0;
            return (
              <div key={r.key}>
                <div className="flex items-baseline justify-between text-xs">
                  <span className="text-foreground">{r.label}</span>
                  <span className="tabular-nums text-muted-foreground">
                    {formatIDRCompact(r.actual)}
                    <span className="text-muted-foreground/60">
                      {" "}
                      / {formatIDRCompact(r.planned)}
                    </span>
                    <span
                      className={cn(
                        "ml-1 font-medium",
                        r.over
                          ? "text-variance-negative"
                          : "text-muted-foreground",
                      )}
                    >
                      {r.planned > 0 ? `${Math.round(r.pct)}%` : "—"}
                    </span>
                  </span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-secondary/50">
                  <div
                    className={cn(
                      "h-full rounded-full",
                      r.over ? "bg-variance-negative" : "bg-brand-teal",
                    )}
                    style={{ width: `${fill}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function TrendChart({
  trend,
}: {
  trend: { month: string; planned: number; actual: number }[];
}) {
  const max = Math.max(1, ...trend.flatMap((t) => [t.planned, t.actual]));
  return (
    <div className="rounded-card border border-glass-border bg-glass-strong p-5 shadow-soft backdrop-blur">
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-foreground">
          Planned vs Spent — last 6 months
        </p>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-brand-teal/30" /> Planned
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-brand-teal" /> Spent
          </span>
        </div>
      </div>
      <div
        className="mt-4 flex items-end justify-between gap-2"
        style={{ height: 160 }}
      >
        {trend.map((t) => (
          <div
            key={t.month}
            className="flex flex-1 flex-col items-center justify-end gap-1"
          >
            <div className="flex h-[128px] items-end gap-1">
              <div
                className="w-3 rounded-t bg-brand-teal/25"
                style={{ height: `${(t.planned / max) * 100}%` }}
                title={`Planned ${formatIDRCompact(t.planned)}`}
              />
              <div
                className="w-3 rounded-t bg-brand-teal"
                style={{ height: `${(t.actual / max) * 100}%` }}
                title={`Spent ${formatIDRCompact(t.actual)}`}
              />
            </div>
            <span className="text-[11px] text-muted-foreground">
              {monthLabel(t.month).split(" ")[0]}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function BudgetDashboard({
  initial,
}: {
  initial: {
    plans: BudgetPlanRow[];
    ads: AdsActual[];
    months: string[];
    today: string;
  };
}) {
  const thisMonth = initial.today.slice(0, 7);
  const monthOptions = useMemo(
    () =>
      Array.from(new Set([thisMonth, ...initial.months])).sort((a, b) =>
        b.localeCompare(a),
      ),
    [initial.months, thisMonth],
  );
  const [month, setMonth] = useState(
    initial.months.includes(thisMonth)
      ? thisMonth
      : (initial.months[0] ?? thisMonth),
  );

  const view = useMemo(
    () =>
      buildBudgetView(
        initial.plans,
        initial.ads,
        month,
        recentMonths(month, 6),
      ),
    [initial.plans, initial.ads, month],
  );

  const empty = view.totalPlanned === 0 && view.totalActual === 0;

  return (
    <div className="space-y-5">
      {/* Month + edit */}
      <section className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2 rounded-md border border-glass-border bg-glass-strong px-3 py-1.5 text-sm shadow-soft backdrop-blur">
          <span className="text-xs text-muted-foreground">Month</span>
          <select
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="bg-transparent text-sm font-medium text-foreground outline-none"
          >
            {monthOptions.map((m) => (
              <option key={m} value={m}>
                {monthLabel(m)}
              </option>
            ))}
          </select>
        </label>
        <Link
          href="/marketing-os/budget/plan"
          className="inline-flex items-center gap-1.5 rounded-md border border-glass-border bg-glass-strong px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-soft backdrop-blur transition-colors hover:text-foreground"
        >
          <PencilLine className="h-3.5 w-3.5" /> Edit / upload plan
        </Link>
      </section>

      {/* KPIs */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi
          label="Total planned"
          value={formatIDRCompact(view.totalPlanned)}
          sub="this month"
        />
        <Kpi
          label="Total spent"
          value={formatIDRCompact(view.totalActual)}
          sub={`incl. ${formatIDRCompact(view.adsActual)} from Ads`}
        />
        <Kpi
          label="Remaining"
          value={formatIDRCompact(view.remaining)}
          sub="of budget"
          tone={view.remaining < 0 ? "warn" : "good"}
        />
        <Kpi
          label="Budget pacing"
          value={`${Math.round(view.pacingPct)}%`}
          sub="spent vs planned"
          tone={view.pacingPct > 100 ? "warn" : "default"}
        />
      </section>

      {empty ? (
        <div className="rounded-card border border-dashed border-glass-border bg-glass-strong p-10 text-center shadow-soft backdrop-blur">
          <p className="text-sm font-semibold text-foreground">
            No budget for {monthLabel(month)} yet
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
            Upload or enter the planned budget to see planned-vs-spent here. Ad
            spend is pulled automatically once this month has ads data.
          </p>
          <Link
            href="/marketing-os/budget/plan"
            className="mt-3 inline-block rounded-md bg-brand-teal px-4 py-1.5 text-sm font-semibold text-white hover:opacity-90"
          >
            Add the plan →
          </Link>
        </div>
      ) : (
        <>
          <section className="grid gap-4 lg:grid-cols-2">
            <Breakdown title="By Channel" rows={view.byChannel} />
            <Breakdown title="By Unit" rows={view.byUnit} />
          </section>
          <TrendChart trend={view.trend} />
        </>
      )}

      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          Planned comes from the Budget Planner. Spent is pulled live from the
          Digital Ads dashboard for Meta / Google / OpenAI / Corporate, and from
          the manual actual you enter for other channels. A red bar means spend
          is over the planned budget.
        </span>
      </p>
    </div>
  );
}
