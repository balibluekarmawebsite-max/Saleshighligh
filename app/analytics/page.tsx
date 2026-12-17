import { EmptyState } from "@/components/dashboard/empty-state";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { SectionCard } from "@/components/dashboard/section-card";
import { Sparkline } from "@/components/dashboard/sparkline";
import { MetricBars, type BarRow } from "@/components/analytics/metric-bars";
import {
  bookingWindow,
  channelMix,
  monthlySeries,
  nationalityMix,
  performance,
} from "@/lib/analytics/calculations";
import {
  filterRangeLabel,
  loadForFilter,
  parseAnalyticsFilter,
  propertyLabel,
} from "@/lib/analytics/data";
import {
  formatIDR,
  formatIDRCompact,
  formatNumber,
  formatRatioPct,
  variancePercent,
} from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AnalyticsOverviewPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const filter = parseAnalyticsFilter(searchParams);
  const { records, range, prevRange } = await loadForFilter(filter);
  const prop = filter.property === "GROUP" ? undefined : filter.property;

  if (records.length === 0) {
    return (
      <div className="mx-auto max-w-6xl">
        <EmptyState
          title="No arrival data yet"
          message={`Import the VHP Arrival Guest list to populate Marketing Analytics for ${propertyLabel(filter.property)}. Once the scraper or an admin upload lands, occupancy, channels, markets and booking pace appear here.`}
        />
      </div>
    );
  }

  const perf = performance(records, range, prop);
  const prev = prevRange ? performance(records, prevRange, prop) : null;

  const occPts =
    perf.occupancy != null && prev?.occupancy != null
      ? (perf.occupancy - prev.occupancy) * 100
      : null;

  const fromY = range.start.getUTCFullYear();
  const toY = range.end.getUTCFullYear() - 1;
  const series = monthlySeries(records, fromY, toY, prop);
  const revSpark = series.map((s) => s.roomRevenue);
  const occSpark = series.map((s) => (s.occupancy ?? 0) * 100);

  const channel = channelMix(records, range, prop);
  const totalChannelNights = channel.reduce((s, c) => s + c.roomNights, 0);
  const channelRows: BarRow[] = channel.map((c) => ({
    label: c.label,
    weight: c.roomNights,
    valueLabel: `${(c.share * 100).toFixed(1)}%`,
    caption: `${formatNumber(c.roomNights)} room-nights · ${formatIDRCompact(c.revenue)}`,
  }));

  const nat = nationalityMix(records, range, prop).slice(0, 8);
  const natRows: BarRow[] = nat.map((n) => ({
    label: n.countryName,
    weight: n.roomNights,
    valueLabel: `${(n.share * 100).toFixed(1)}%`,
    caption: `${formatNumber(n.roomNights)} room-nights · ${formatNumber(n.arrivals)} arrivals`,
  }));

  const bw = bookingWindow(records, range, prop);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <p className="text-sm text-muted-foreground">
        {propertyLabel(filter.property)} · {filterRangeLabel(filter)} ·{" "}
        {formatNumber(records.length)} reservations loaded
        {prev ? " · deltas are year-on-year" : ""}
      </p>

      {/* KPI row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <KpiCard
          label="Occupancy"
          value={formatRatioPct(perf.occupancy)}
          deltaPct={occPts}
          deltaUnit="pts"
          spark={occSpark}
        />
        <KpiCard label="ADR" value={formatIDR(perf.adr)} deltaPct={variancePercent(perf.adr, prev?.adr)} />
        <KpiCard label="RevPAR" value={formatIDR(perf.revpar)} deltaPct={variancePercent(perf.revpar, prev?.revpar)} />
        <KpiCard
          label="Room Revenue"
          value={formatIDRCompact(perf.roomRevenue)}
          deltaPct={variancePercent(perf.roomRevenue, prev?.roomRevenue)}
          spark={revSpark}
        />
        <KpiCard
          label="Arrivals"
          value={formatNumber(perf.arrivals)}
          deltaPct={variancePercent(perf.arrivals, prev?.arrivals)}
        />
        <KpiCard
          label="Room-nights sold"
          value={formatNumber(perf.roomNights)}
          deltaPct={variancePercent(perf.roomNights, prev?.roomNights)}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard
          title="Channel mix"
          description={`Share of room-nights by booking channel (${formatNumber(totalChannelNights)} total).`}
        >
          <MetricBars rows={channelRows} />
        </SectionCard>

        <SectionCard title="Top source markets" description="Guest nationality by room-nights.">
          <MetricBars rows={natRows} />
        </SectionCard>
      </div>

      <SectionCard
        title="Booking window"
        description={`Lead time from booking to arrival. Coverage ${(bw.coverage * 100).toFixed(0)}% (${formatNumber(bw.withLeadTime)} of ${formatNumber(bw.total)} reservations carry a booking date)${bw.avgLeadTimeDays != null ? ` · avg ${Math.round(bw.avgLeadTimeDays)} days` : ""}.`}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 pr-4 font-medium">Window</th>
                <th className="py-2 pr-4 text-right font-medium">Reservations</th>
                <th className="py-2 pr-4 text-right font-medium">Share</th>
                <th className="py-2 text-right font-medium">Avg rate (ADR)</th>
              </tr>
            </thead>
            <tbody>
              {bw.buckets.map((b) => (
                <tr key={b.key} className="border-b border-border/50">
                  <td className="py-2 pr-4 font-medium text-foreground">{b.label}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatNumber(b.arrivals)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{(b.share * 100).toFixed(1)}%</td>
                  <td className="py-2 text-right tabular-nums">{formatIDR(b.adr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard
        title="Monthly trend"
        description={`Occupancy and room revenue by month across ${fromY === toY ? fromY : `${fromY}–${toY}`}.`}
      >
        <div className="grid gap-6 sm:grid-cols-2">
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Occupancy</p>
            {occSpark.length > 1 ? (
              <Sparkline data={occSpark} width={360} height={72} className="w-full" />
            ) : (
              <p className="text-sm text-muted-foreground">—</p>
            )}
          </div>
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">Room revenue</p>
            {revSpark.length > 1 ? (
              <Sparkline data={revSpark} width={360} height={72} className="w-full" />
            ) : (
              <p className="text-sm text-muted-foreground">—</p>
            )}
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
