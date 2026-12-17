import { cn } from "@/lib/utils";

export interface BarRow {
  label: string;
  /** Numeric weight driving the bar width (e.g. room-nights). */
  weight: number;
  /** Preformatted headline value shown at the right. */
  valueLabel: string;
  /** Optional secondary caption under the label (e.g. share %, ADR). */
  caption?: string;
  /** Optional highlight (e.g. unmapped / warning rows). */
  muted?: boolean;
}

/** A simple labelled horizontal-bar list (no chart lib) — brand-teal fill. */
export function MetricBars({ rows, emptyText = "No data." }: { rows: BarRow[]; emptyText?: string }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">{emptyText}</p>;
  const max = Math.max(...rows.map((r) => r.weight), 1);
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label} className="space-y-1">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className={cn("font-medium", r.muted ? "text-muted-foreground" : "text-foreground")}>
              {r.label}
            </span>
            <span className="tabular-nums text-foreground">{r.valueLabel}</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-secondary">
            <div
              className={cn("h-full rounded-full", r.muted ? "bg-muted-foreground/40" : "bg-brand-teal")}
              style={{ width: `${Math.max(2, (r.weight / max) * 100)}%` }}
            />
          </div>
          {r.caption && <p className="text-xs text-muted-foreground">{r.caption}</p>}
        </li>
      ))}
    </ul>
  );
}
