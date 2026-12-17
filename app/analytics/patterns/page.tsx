import { EmptyState } from "@/components/dashboard/empty-state";
import { ExportableCard } from "@/components/dashboard/exportable-card";
import { SectionCard } from "@/components/dashboard/section-card";
import { WeekdayChart } from "@/components/analytics/charts/weekday-chart";
import { roomNightsByWeekday, type WeekdayStat } from "@/lib/analytics/calculations";
import {
  filterRangeLabel,
  loadForFilter,
  parseAnalyticsFilter,
  propertyLabel,
} from "@/lib/analytics/data";
import { formatIDR, formatIDRCompact, formatNumber, formatRatioPct, formatVariancePercent } from "@/lib/format";

export const dynamic = "force-dynamic";

function aggregate(rows: WeekdayStat[]) {
  const roomNights = rows.reduce((s, w) => s + w.roomNights, 0);
  const capacity = rows.reduce((s, w) => s + w.capacityRoomNights, 0);
  const revenue = rows.reduce((s, w) => s + w.revenue, 0);
  return {
    occupancy: capacity > 0 ? roomNights / capacity : null,
    adr: roomNights > 0 ? revenue / roomNights : null,
  };
}

export default async function AnalyticsPatternsPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const filter = parseAnalyticsFilter(searchParams);
  const { records, range } = await loadForFilter(filter);
  const prop = filter.property === "GROUP" ? undefined : filter.property;

  if (records.length === 0) {
    return (
      <div className="mx-auto max-w-6xl">
        <EmptyState title="No arrival data yet" message="Import the VHP arrival list to see day-of-week patterns." />
      </div>
    );
  }

  const weekdays = roomNightsByWeekday(records, range, prop);
  if (weekdays.reduce((s, w) => s + w.roomNights, 0) === 0) {
    return (
      <div className="mx-auto max-w-6xl">
        <EmptyState
          title="No arrivals in this period"
          message={`No ${propertyLabel(filter.property)} arrivals fall in ${filterRangeLabel(filter)} — try another year.`}
        />
      </div>
    );
  }
  const weekend = aggregate(weekdays.filter((w) => w.isWeekend));
  const midweek = aggregate(weekdays.filter((w) => !w.isWeekend));
  const busiest = weekdays.reduce((best, w) => ((w.occupancy ?? -1) > (best.occupancy ?? -1) ? w : best));

  const premium =
    weekend.adr != null && midweek.adr != null && midweek.adr > 0
      ? (weekend.adr / midweek.adr - 1) * 100
      : null;
  const occPts =
    weekend.occupancy != null && midweek.occupancy != null
      ? (weekend.occupancy - midweek.occupancy) * 100
      : null;

  const chartData = weekdays.map((w) => ({
    label: w.label,
    occupancy: w.occupancy != null ? w.occupancy * 100 : null,
    adr: w.adr,
    isWeekend: w.isWeekend,
  }));

  const stat = (label: string, value: string, sub?: string) => (
    <div className="rounded-lg border border-border p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-foreground">{value}</p>
      {sub && <p className="mt-1 text-xs text-muted-foreground">{sub}</p>}
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <p className="text-sm text-muted-foreground">
        {propertyLabel(filter.property)} · {filterRangeLabel(filter)} · occupied room-nights by the night&apos;s weekday
      </p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stat("Weekend occupancy", formatRatioPct(weekend.occupancy), "Fri & Sat nights")}
        {stat("Weekday occupancy", formatRatioPct(midweek.occupancy), "Sun–Thu nights")}
        {stat("Weekend rate premium", formatVariancePercent(premium), "weekend ADR vs weekday")}
        {stat("Busiest night", busiest.label, formatRatioPct(busiest.occupancy))}
      </div>

      <ExportableCard
        title="Occupancy by day of week"
        description="Night-accurate occupancy per weekday (weekend nights in gold) with ADR overlaid."
        fileName={`analytics-weekday-${filter.property}-${filter.year}`}
      >
        <WeekdayChart data={chartData} />
      </ExportableCard>

      {occPts != null && (
        <SectionCard title="Read-out" description="Weekend (Fri–Sat) vs weekday nights.">
          <p className="text-sm text-muted-foreground">
            Weekend nights{" "}
            {Math.abs(occPts) >= 0.05 ? (
              <>
                run{" "}
                <span className="font-medium text-foreground">
                  {Math.abs(occPts).toFixed(1)} pts {occPts > 0 ? "higher" : "lower"}
                </span>{" "}
                occupancy than weekdays
              </>
            ) : (
              <>
                run <span className="font-medium text-foreground">broadly in line with</span> weekday occupancy
              </>
            )}
            {premium != null &&
              Math.abs(premium) >= 0.05 &&
              (premium > 0 ? (
                <>
                  {" "}
                  and command a{" "}
                  <span className="font-medium text-foreground">{premium.toFixed(2)}% rate premium</span>
                </>
              ) : (
                <>
                  {" "}
                  and sit at a{" "}
                  <span className="font-medium text-foreground">{Math.abs(premium).toFixed(2)}% rate discount</span>
                </>
              ))}
            .
          </p>
        </SectionCard>
      )}

      <SectionCard title="Day-of-week breakdown" description="Occupied room-nights, occupancy, revenue and ADR by the night's weekday.">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 pr-4 font-medium">Day</th>
                <th className="py-2 pr-4 text-right font-medium">Room-nights</th>
                <th className="py-2 pr-4 text-right font-medium">Occupancy</th>
                <th className="py-2 pr-4 text-right font-medium">Revenue</th>
                <th className="py-2 text-right font-medium">ADR</th>
              </tr>
            </thead>
            <tbody>
              {weekdays.map((w) => (
                <tr key={w.weekday} className="border-b border-border/50">
                  <td className="py-2 pr-4 font-medium text-foreground">
                    {w.label}
                    {w.isWeekend && (
                      <span className="ml-2 rounded bg-brand-gold/15 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-brand-gold-dark">
                        weekend
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatNumber(w.roomNights)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatRatioPct(w.occupancy)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatIDRCompact(w.revenue)}</td>
                  <td className="py-2 text-right tabular-nums">{formatIDR(w.adr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
