import { formatIDRCompact } from "@/lib/format";
import { MOS_DATA, type MosBudgetRow } from "@/lib/marketing-os/data";
import { cn } from "@/lib/utils";

const pct = (n: number, d: number) => (d > 0 ? (n / d) * 100 : 0);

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

function Breakdown({ title, rows }: { title: string; rows: MosBudgetRow[] }) {
  const maxPlanned = Math.max(1, ...rows.map((r) => r.planned));
  return (
    <div className="rounded-card border border-glass-border bg-glass-strong p-5 shadow-soft backdrop-blur">
      <p className="text-sm font-semibold text-foreground">{title}</p>
      <div className="mt-3 space-y-3">
        {rows.map((r) => {
          const over = r.spent > r.planned;
          return (
            <div key={r.label}>
              <div className="flex items-baseline justify-between text-xs">
                <span className="text-foreground">{r.label}</span>
                <span className="tabular-nums text-muted-foreground">
                  {formatIDRCompact(r.spent)}
                  <span className="text-muted-foreground/60">
                    {" "}
                    / {formatIDRCompact(r.planned)}
                  </span>
                  <span
                    className={cn(
                      "ml-1 font-medium",
                      over ? "text-variance-negative" : "text-foreground",
                    )}
                  >
                    {pct(r.spent, r.planned).toFixed(0)}%
                  </span>
                </span>
              </div>
              {/* Track length = planned relative to the biggest row; fill = spent within planned. */}
              <div className="mt-1 h-2.5 w-full">
                <div
                  className="h-full rounded-full bg-secondary/40"
                  style={{ width: `${pct(r.planned, maxPlanned)}%` }}
                >
                  <div
                    className={cn(
                      "h-full rounded-full",
                      over ? "bg-variance-negative" : "bg-brand-teal",
                    )}
                    style={{
                      width: `${Math.min(100, pct(r.spent, r.planned))}%`,
                    }}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function BudgetView() {
  const b = MOS_DATA.budget;
  const remaining = b.totalPlanned - b.totalSpent;
  const pacing = pct(b.totalSpent, b.totalPlanned);
  const maxMonth = Math.max(
    1,
    ...b.byMonth.map((m) => Math.max(m.planned, m.spent)),
  );

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          label="Total Planned"
          value={formatIDRCompact(b.totalPlanned)}
          sub="this month"
        />
        <Kpi
          label="Total Spent"
          value={formatIDRCompact(b.totalSpent)}
          sub="month-to-date"
        />
        <Kpi
          label="Remaining"
          value={formatIDRCompact(remaining)}
          sub="of budget"
          tone={remaining < 0 ? "warn" : "good"}
        />
        <Kpi
          label="Budget Pacing"
          value={`${pacing.toFixed(0)}%`}
          sub="spent vs planned"
          tone={pacing > 100 ? "warn" : "default"}
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <Breakdown title="By Channel" rows={b.byChannel} />
        <Breakdown title="By Unit" rows={b.byUnit} />
      </section>

      <section className="rounded-card border border-glass-border bg-glass-strong p-5 shadow-soft backdrop-blur">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-foreground">
            Planned vs Spent — last 6 months
          </p>
          <div className="flex items-center gap-3 text-[11px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-sm bg-secondary" />{" "}
              Planned
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-sm bg-brand-teal" />{" "}
              Spent
            </span>
          </div>
        </div>
        <div className="mt-4 flex h-40 items-end gap-3">
          {b.byMonth.map((m) => (
            <div
              key={m.month}
              className="flex flex-1 flex-col items-center gap-1.5"
            >
              <div className="flex h-32 w-full items-end justify-center gap-1">
                <div
                  className="w-3.5 rounded-t bg-secondary"
                  style={{ height: `${pct(m.planned, maxMonth)}%` }}
                  title={`Planned ${formatIDRCompact(m.planned)}`}
                />
                <div
                  className="w-3.5 rounded-t bg-brand-teal"
                  style={{ height: `${pct(m.spent, maxMonth)}%` }}
                  title={`Spent ${formatIDRCompact(m.spent)}`}
                />
              </div>
              <span className="text-[11px] text-muted-foreground">
                {m.month}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
