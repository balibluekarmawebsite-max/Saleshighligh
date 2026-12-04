import { MOS_DATA } from "@/lib/marketing-os/data";
import { cn } from "@/lib/utils";

const MAX = 120; // capacity bar runs 0–120%; the gridline marks 100%.

function tone(pct: number): { bar: string; text: string } {
  if (pct > 100)
    return { bar: "bg-variance-negative", text: "text-variance-negative" };
  if (pct >= 85)
    return {
      bar: "bg-[hsl(var(--brand-gold))]",
      text: "text-[hsl(var(--gold-ink))]",
    };
  return { bar: "bg-brand-teal", text: "text-muted-foreground" };
}

/** Team Workload — utilisation per person, most-loaded first. */
export function WorkloadView() {
  const team = [...MOS_DATA.workload].sort(
    (a, b) => b.capacityPct - a.capacityPct,
  );
  const avg = Math.round(
    team.reduce((s, m) => s + m.capacityPct, 0) / (team.length || 1),
  );
  const over = team.filter((m) => m.capacityPct > 100).length;
  const openTasks = team.reduce((s, m) => s + m.openTasks, 0);

  const Count = ({
    n,
    label,
    warn,
  }: {
    n: number | string;
    label: string;
    warn?: boolean;
  }) => (
    <span className="inline-flex items-center gap-1.5 rounded-card border border-glass-border bg-glass-strong px-3 py-1.5 text-sm shadow-soft backdrop-blur">
      <span
        className={cn(
          "font-semibold tabular-nums",
          warn ? "text-variance-negative" : "text-foreground",
        )}
      >
        {n}
      </span>
      <span className="text-muted-foreground">{label}</span>
    </span>
  );

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-center gap-2">
        <Count n={team.length} label="people" />
        <Count n={`${avg}%`} label="avg utilisation" warn={avg > 100} />
        <Count n={over} label="over capacity" warn={over > 0} />
        <Count n={openTasks} label="open tasks" />
      </section>

      <div className="rounded-card border border-glass-border bg-glass-strong p-5 shadow-soft backdrop-blur">
        <ul className="divide-glass-border/60 divide-y">
          {team.map((m) => {
            const t = tone(m.capacityPct);
            return (
              <li key={m.name} className="py-3.5 first:pt-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="text-sm font-semibold text-foreground">
                    {m.name}
                  </p>
                  <p className="shrink-0 text-xs text-muted-foreground">
                    {m.activeProjects} projects · {m.openTasks} tasks
                  </p>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {m.role} · <span className="italic">{m.focus}</span>
                </p>
                <div className="mt-2 flex items-center gap-3">
                  <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-secondary/50">
                    <div
                      className={cn("h-full rounded-full", t.bar)}
                      style={{
                        width: `${(Math.min(m.capacityPct, MAX) / MAX) * 100}%`,
                      }}
                    />
                    {/* 100% capacity marker */}
                    <span
                      className="absolute inset-y-0 w-px bg-foreground/30"
                      style={{ left: `${(100 / MAX) * 100}%` }}
                    />
                  </div>
                  <span
                    className={cn(
                      "w-12 shrink-0 text-right text-xs font-semibold tabular-nums",
                      t.text,
                    )}
                  >
                    {m.capacityPct}%
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <p className="text-xs text-muted-foreground">
        The line marks 100% capacity — anyone past it is over-allocated this
        month.
      </p>
    </div>
  );
}
