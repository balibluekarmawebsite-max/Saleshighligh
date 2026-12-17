import { EmptyState } from "@/components/dashboard/empty-state";
import { ExportableCard } from "@/components/dashboard/exportable-card";
import { SectionCard } from "@/components/dashboard/section-card";
import { MetricBars, type BarRow } from "@/components/analytics/metric-bars";
import {
  SeasonalityLinesChart,
  type SeasonalitySeries,
} from "@/components/analytics/charts/seasonality-lines-chart";
import { monthlySeries, occupancyByCalendarMonth } from "@/lib/analytics/calculations";
import {
  loadForFilter,
  parseAnalyticsFilter,
  propertyLabel,
} from "@/lib/analytics/data";
import { formatRatioPct } from "@/lib/format";

export const dynamic = "force-dynamic";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Teal cell background scaled by occupancy (0–1). */
function cellStyle(occ: number | null): React.CSSProperties {
  if (occ == null) return {};
  const alpha = Math.min(0.85, Math.max(0.05, occ * 0.85));
  return { backgroundColor: `rgba(15, 76, 92, ${alpha})`, color: alpha > 0.45 ? "white" : undefined };
}

export default async function AnalyticsSeasonalityPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const filter = parseAnalyticsFilter(searchParams);
  const { records, presentYears } = await loadForFilter(filter);
  const prop = filter.property === "GROUP" ? undefined : filter.property;

  if (records.length === 0) {
    return (
      <div className="mx-auto max-w-6xl">
        <EmptyState title="No arrival data yet" message="Import the VHP arrival list to see seasonality." />
      </div>
    );
  }

  const byMonth = occupancyByCalendarMonth(records, prop);
  const monthBars: BarRow[] = byMonth.map((m) => ({
    label: MONTHS[m.month - 1]!,
    weight: m.occupancy ?? 0,
    valueLabel: formatRatioPct(m.occupancy),
  }));

  const years = [...presentYears].sort((a, b) => a - b);
  const fromY = years[0] ?? new Date().getUTCFullYear();
  const toY = years[years.length - 1] ?? fromY;
  const series = monthlySeries(records, fromY, toY, prop);
  // index occupancy by `${year}-${month}`.
  const occAt = new Map(series.map((s) => [`${s.year}-${s.month}`, s.occupancy]));

  // One line per year; occupancy as a 0–100 percentage, null where a month has no data.
  const lineSeries: SeasonalitySeries[] = years.map((y) => ({
    year: y,
    values: MONTHS.map((_, i) => {
      const occ = occAt.get(`${y}-${i + 1}`);
      return occ == null ? null : occ * 100;
    }),
  }));

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <p className="text-sm text-muted-foreground">
        {propertyLabel(filter.property)} · seasonality across {fromY === toY ? fromY : `${fromY}–${toY}`} (all years)
      </p>

      <ExportableCard
        title="Occupancy by month, per year"
        description="One line per year — compare the shape of the season year over year."
        fileName={`analytics-seasonality-${filter.property}`}
      >
        <SeasonalityLinesChart months={MONTHS} series={lineSeries} />
      </ExportableCard>

      <SectionCard title="Average occupancy by month" description="Pooled across every year of data.">
        <MetricBars rows={monthBars} />
      </SectionCard>

      <SectionCard title="Occupancy heatmap" description="Occupancy by year × month — darker is busier.">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-center text-xs">
            <thead>
              <tr className="text-muted-foreground">
                <th className="px-2 py-1 text-left font-medium">Year</th>
                {MONTHS.map((m) => (
                  <th key={m} className="px-2 py-1 font-medium">{m}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {years.map((y) => (
                <tr key={y}>
                  <td className="px-2 py-1 text-left font-semibold text-foreground">{y}</td>
                  {MONTHS.map((_, i) => {
                    const occ = occAt.get(`${y}-${i + 1}`) ?? null;
                    return (
                      <td key={i} className="border border-border/40 px-2 py-1 tabular-nums" style={cellStyle(occ)}>
                        {occ != null ? `${Math.round(occ * 100)}%` : "—"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
