import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

import { canAccessMosSection, getCurrentUser } from "@/lib/auth-helpers";
import { MOS_DATA, type MosKpi } from "@/lib/marketing-os/data";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

function DeltaChip({ deltaPct }: { deltaPct: number | null }) {
  if (deltaPct === null) return null;
  const up = deltaPct >= 0;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-1.5 py-0.5 text-[11px] font-semibold",
        up
          ? "bg-variance-positive/10 text-variance-positive"
          : "bg-variance-negative/10 text-variance-negative",
      )}
    >
      {up ? "▲" : "▼"} {Math.abs(deltaPct).toFixed(1)}%
    </span>
  );
}

function KpiCard({ kpi }: { kpi: MosKpi }) {
  return (
    <div className="rounded-card border border-glass-border bg-glass-strong p-5 shadow-soft backdrop-blur">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {kpi.label}
        </p>
        <DeltaChip deltaPct={kpi.deltaPct} />
      </div>
      <p
        className={cn(
          "mt-2 text-2xl font-semibold",
          kpi.tone === "good" ? "text-variance-positive" : "text-foreground",
        )}
      >
        {kpi.value}
      </p>
      {kpi.sub && (
        <p className="mt-0.5 text-xs text-muted-foreground">{kpi.sub}</p>
      )}
    </div>
  );
}

/** A labelled meter for the health panel (0–100). */
function Meter({
  label,
  pct,
  tone = "teal",
}: {
  label: string;
  pct: number;
  tone?: "teal" | "gold";
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-sm font-semibold tabular-nums text-foreground">
          {pct}%
        </p>
      </div>
      <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-secondary/50">
        <div
          className={cn(
            "h-full rounded-full",
            tone === "gold" ? "bg-[hsl(var(--brand-gold))]" : "bg-brand-teal",
          )}
          style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
        />
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "warn" | "default";
}) {
  return (
    <div className="rounded-md border border-glass-border bg-background/40 px-3 py-2">
      <p
        className={cn(
          "text-xl font-semibold tabular-nums",
          tone === "warn" && value > 0
            ? "text-variance-negative"
            : "text-foreground",
        )}
      >
        {value}
      </p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}

export default async function MarketingOsHome() {
  const { kpis, health, modules, asOf, status } = MOS_DATA;
  const me = await getCurrentUser();
  // Only show module cards this user may open.
  const visibleModules = modules.filter((m) => canAccessMosSection(me, m.view));

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          Marketing OS
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          One screen for all Blue Karma marketing work — campaigns, projects,
          deadlines, budget and approvals. ·{" "}
          <span className="font-medium text-foreground">{asOf}</span>
        </p>
      </div>

      {/* KPI row */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((k) => (
          <KpiCard key={k.key} kpi={k} />
        ))}
      </section>

      {/* Management health */}
      <section className="rounded-card border border-glass-border bg-glass-strong p-5 shadow-soft backdrop-blur">
        <p className="text-sm font-semibold text-foreground">
          Management Health
        </p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Marketing health, budget pacing and what needs attention.
        </p>
        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          <div className="space-y-4">
            <Meter
              label="Marketing health (composite)"
              pct={health.marketingHealthPct}
            />
            <Meter
              label="Budget pacing (spent vs planned)"
              pct={health.budgetPacingPct}
              tone="gold"
            />
            <Meter label="Projects on track" pct={health.onTrackPct} />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2">
            <Stat label="Active projects" value={health.activeProjects} />
            <Stat label="Due this week" value={health.dueThisWeek} />
            <Stat label="Overdue" value={health.overdue} tone="warn" />
            <Stat
              label="Pending approvals"
              value={health.pendingApprovals}
              tone="warn"
            />
          </div>
        </div>
      </section>

      {/* Modules grid */}
      <section>
        <p className="mb-3 text-sm font-semibold text-foreground">Modules</p>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleModules.map((m) => {
            const Icon = m.icon;
            return (
              <Link
                key={m.view}
                href={m.href}
                className="group rounded-card border border-glass-border bg-glass-strong p-5 shadow-soft backdrop-blur transition-colors hover:border-brand-teal/50"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-teal/10 text-brand-teal">
                    <Icon className="h-5 w-5" />
                  </span>
                  <ArrowUpRight className="h-4 w-4 text-muted-foreground transition-colors group-hover:text-brand-teal" />
                </div>
                <p className="mt-3 text-sm font-semibold text-foreground">
                  {m.label}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                  {m.blurb}
                </p>
                <p className="mt-2 text-[11px] text-muted-foreground/80">
                  Source: {m.source}
                </p>
              </Link>
            );
          })}
        </div>
      </section>

      {/* Data-source note */}
      <p className="rounded-md border border-dashed border-glass-border bg-background/40 px-4 py-3 text-xs text-muted-foreground">
        {status}. All figures are realistic placeholders — each module will read
        from its noted live source (Meta &amp; Google Ads, VHP revenue, the
        project database) as they are connected, without changing these views.
      </p>
    </div>
  );
}
