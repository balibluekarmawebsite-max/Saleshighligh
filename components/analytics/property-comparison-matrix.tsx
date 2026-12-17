import { cn } from "@/lib/utils";
import { formatIDR, formatNumber, formatRatioPct } from "@/lib/format";

export interface CompareColumn {
  code: string;
  name: string;
}

export interface CompareMetricRow {
  label: string;
  format: "ratio" | "idr" | "number";
  /** One value per column, aligned to `columns`. */
  perProperty: (number | null)[];
  /** Blended group value shown in the final column. */
  group: number | null;
  /** Optional caption shown under the metric label. */
  note?: string;
}

function fmt(value: number | null, format: CompareMetricRow["format"]): string {
  if (value == null) return "—";
  if (format === "ratio") return formatRatioPct(value);
  if (format === "idr") return formatIDR(value);
  return formatNumber(value);
}

/** Teal heat scaled by the cell's share of its row's leading property. */
function heat(value: number | null, max: number): React.CSSProperties {
  if (value == null || max <= 0) return {};
  const t = Math.min(1, Math.max(0, value / max));
  const alpha = 0.06 + t * 0.6;
  return { backgroundColor: `rgba(15, 76, 92, ${alpha})`, color: alpha > 0.42 ? "white" : undefined };
}

/**
 * KPI rows × property columns, each metric row shaded so the leading property
 * reads darkest. The final column is the blended group total (never shaded).
 */
export function PropertyComparisonMatrix({
  columns,
  metrics,
  highlightCode = null,
}: {
  columns: CompareColumn[];
  metrics: CompareMetricRow[];
  highlightCode?: string | null;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-xs uppercase tracking-wide text-muted-foreground">
            <th className="py-2 pr-4 text-left font-medium">Metric</th>
            {columns.map((c) => (
              <th
                key={c.code}
                className={cn(
                  "px-3 py-2 text-right font-medium",
                  highlightCode === c.code && "text-brand-teal",
                )}
                title={c.name}
              >
                {c.code}
              </th>
            ))}
            <th className="py-2 pl-3 text-right font-semibold text-foreground">Group</th>
          </tr>
        </thead>
        <tbody>
          {metrics.map((m) => {
            const present = m.perProperty.filter((v): v is number => v != null);
            const max = present.length ? Math.max(...present) : 0;
            return (
              <tr key={m.label} className="border-b border-border/50">
                <td className="py-2 pr-4 text-left">
                  <span className="font-medium text-foreground">{m.label}</span>
                  {m.note && <span className="ml-1 text-xs text-muted-foreground">{m.note}</span>}
                </td>
                {m.perProperty.map((v, i) => {
                  const code = columns[i]?.code ?? String(i);
                  return (
                    <td
                      key={code}
                      className={cn(
                        "px-3 py-2 text-right tabular-nums",
                        highlightCode === code && "ring-1 ring-inset ring-brand-gold/70",
                      )}
                      style={heat(v, max)}
                    >
                      {fmt(v, m.format)}
                    </td>
                  );
                })}
                <td className="py-2 pl-3 text-right font-semibold tabular-nums text-foreground">
                  {fmt(m.group, m.format)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
