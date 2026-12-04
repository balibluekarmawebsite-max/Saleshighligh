import { formatIDRCompact } from "@/lib/format";
import { MOS_DATA, type MosUnitPerf } from "@/lib/marketing-os/data";
import { cn } from "@/lib/utils";

function achievement(u: MosUnitPerf): number {
  return u.target > 0 ? (u.revenue / u.target) * 100 : 0;
}

function UnitCard({ u }: { u: MosUnitPerf }) {
  const ach = achievement(u);
  const good = ach >= 100;
  return (
    <div className="rounded-card border border-glass-border bg-glass-strong p-5 shadow-soft backdrop-blur">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">{u.unit}</h3>
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums",
            good
              ? "bg-variance-positive/10 text-variance-positive"
              : "bg-variance-negative/10 text-variance-negative",
          )}
        >
          {ach.toFixed(0)}%
        </span>
      </div>

      <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
        {formatIDRCompact(u.revenue)}
      </p>
      <p className="text-xs text-muted-foreground">
        target {formatIDRCompact(u.target)}
      </p>

      {/* revenue vs target */}
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary/50">
        <div
          className={cn(
            "h-full rounded-full",
            good ? "bg-variance-positive" : "bg-[hsl(var(--brand-gold))]",
          )}
          style={{ width: `${Math.min(ach, 100)}%` }}
        />
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div>
          <dt className="text-[11px] text-muted-foreground">Bookings</dt>
          <dd className="text-sm font-semibold tabular-nums text-foreground">
            {u.bookings.toLocaleString("en-US")}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted-foreground">Mktg spend</dt>
          <dd className="text-sm font-semibold tabular-nums text-foreground">
            {formatIDRCompact(u.spend)}
          </dd>
        </div>
        <div>
          <dt className="text-[11px] text-muted-foreground">Rev / spend</dt>
          <dd className="text-sm font-semibold tabular-nums text-brand-teal">
            {u.roas.toFixed(1)}×
          </dd>
        </div>
      </dl>
    </div>
  );
}

/** Business Units — per-unit marketing performance for Hotels, Restaurants, Spa. */
export function UnitsView() {
  const units = MOS_DATA.units;
  const revenue = units.reduce((s, u) => s + u.revenue, 0);
  const target = units.reduce((s, u) => s + u.target, 0);
  const bookings = units.reduce((s, u) => s + u.bookings, 0);
  const spend = units.reduce((s, u) => s + u.spend, 0);
  const groupAch = target > 0 ? (revenue / target) * 100 : 0;
  const blended = spend > 0 ? revenue / spend : 0;

  const Stat = ({
    label,
    value,
    tone,
  }: {
    label: string;
    value: string;
    tone?: string;
  }) => (
    <div className="rounded-card border border-glass-border bg-glass-strong px-4 py-3 shadow-soft backdrop-blur">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p
        className={cn(
          "text-lg font-semibold tabular-nums",
          tone ?? "text-foreground",
        )}
      >
        {value}
      </p>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Group totals */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Group revenue" value={formatIDRCompact(revenue)} />
        <Stat
          label="vs target"
          value={`${groupAch.toFixed(0)}%`}
          tone={
            groupAch >= 100
              ? "text-variance-positive"
              : "text-variance-negative"
          }
        />
        <Stat label="Bookings" value={bookings.toLocaleString("en-US")} />
        <Stat
          label="Blended rev / spend"
          value={`${blended.toFixed(1)}×`}
          tone="text-brand-teal"
        />
      </section>

      {/* Per-unit cards */}
      <section className="grid gap-4 md:grid-cols-3">
        {units.map((u) => (
          <UnitCard key={u.unit} u={u} />
        ))}
      </section>
    </div>
  );
}
