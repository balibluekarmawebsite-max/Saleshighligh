import { ExportableCard } from "@/components/dashboard/exportable-card";
import { EmptyState } from "@/components/dashboard/empty-state";
import { KpiCard } from "@/components/dashboard/kpi-card";
import { RevenueMixChart } from "@/components/charts/revenue-mix-chart";
import { LeadTimeChart } from "@/components/analytics/charts/lead-time-chart";
import { MonthlyTrendChart } from "@/components/analytics/charts/monthly-trend-chart";
import { RankedBarChart } from "@/components/analytics/charts/ranked-bar-chart";
import {
  bookingWindow,
  channelMix,
  monthlySeries,
  nationalityMix,
  performance,
} from "@/lib/analytics/calculations";
import {
  compareCaption,
  filterRangeLabel,
  loadForFilter,
  parseAnalyticsFilter,
  propertyLabel,
} from "@/lib/analytics/data";
import { loadRecap } from "@/lib/analytics/actuals-data";
import {
  formatIDR,
  formatNumber,
  formatRatioPct,
  variancePercent,
} from "@/lib/format";

export const dynamic = "force-dynamic";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default async function AnalyticsOverviewPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const filter = parseAnalyticsFilter(searchParams);
  const { records, range, prevRange, presentYears } = await loadForFilter(filter);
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

  // Headline recap (occupancy / ADR / RevPAR / revenue / RN sold) prefers the
  // precise PMS monthly actuals so it matches the weekly report's Section B; a
  // custom day range or a period not yet pulled falls back to the arrival-list
  // computation. The breakdowns further down always use the arrival list.
  const recap = await loadRecap(filter, presentYears);
  const usePms = recap.basis === "pms" && recap.current != null;
  const cur = usePms ? recap.current! : perf;
  const cmp = usePms ? recap.previous : prev;
  const occPts =
    cur.occupancy != null && cmp?.occupancy != null ? (cur.occupancy - cmp.occupancy) * 100 : null;

  // Monthly trend spans the calendar year(s) the selected period falls in, so a
  // single month or custom range still shows its months in context. `range.end`
  // is exclusive, so read the year from the last day actually inside the range.
  const lastDay = new Date(range.end.getTime() - 86_400_000);
  const fromY = range.start.getUTCFullYear();
  const toY = lastDay.getUTCFullYear();
  const series = monthlySeries(records, fromY, toY, prop);
  // Prefer the PMS month figure where one exists (keeps the trend consistent
  // with the headline KPIs), otherwise the arrival-list month point.
  const merged = series.map((s) => {
    const pms = recap.monthly.get(`${s.year}-${s.month}`);
    return {
      year: s.year,
      month: s.month,
      roomRevenue: pms?.hasData ? pms.roomRevenue : s.roomRevenue,
      occupancy: pms?.hasData ? pms.occupancy : s.occupancy,
    };
  });
  const occSpark = merged.map((s) => (s.occupancy ?? 0) * 100);
  const revSpark = merged.map((s) => s.roomRevenue);
  const trend = merged.map((s) => ({
    label: fromY === toY ? MONTHS[s.month - 1]! : `${MONTHS[s.month - 1]} ’${String(s.year).slice(2)}`,
    roomRevenue: s.roomRevenue,
    occupancy: s.occupancy != null ? s.occupancy * 100 : null,
  }));

  const channel = channelMix(records, range, prop);
  const channelDonut = channel.map((c) => ({ label: c.label, value: c.roomNights }));

  const nat = nationalityMix(records, range, prop).slice(0, 10);
  const marketBars = nat.map((n) => ({ label: n.countryName, value: n.roomNights }));

  const bw = bookingWindow(records, range, prop);
  const leadTime = bw.buckets.map((b) => ({ bucket: b.label, share: b.share * 100, adr: b.adr }));

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <p className="text-sm text-muted-foreground">
        {propertyLabel(filter.property)} · {filterRangeLabel(filter)} · {formatNumber(perf.arrivals)} reservations
        {` · headline from ${usePms ? "PMS actuals" : "arrival list"}`}
        {cmp ? ` · deltas ${compareCaption(filter)}` : ""}
      </p>

      {/* KPI row */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <KpiCard label="Occupancy" value={formatRatioPct(cur.occupancy)} deltaPct={occPts} deltaUnit="pts" spark={occSpark} />
        <KpiCard label="ADR" value={formatIDR(cur.adr)} deltaPct={variancePercent(cur.adr, cmp?.adr)} />
        <KpiCard label="RevPAR" value={formatIDR(cur.revpar)} deltaPct={variancePercent(cur.revpar, cmp?.revpar)} />
        <KpiCard label="Room Revenue" value={formatIDR(cur.roomRevenue)} deltaPct={variancePercent(cur.roomRevenue, cmp?.roomRevenue)} spark={revSpark} />
        <KpiCard label="Arrivals" value={formatNumber(perf.arrivals)} deltaPct={variancePercent(perf.arrivals, prev?.arrivals)} />
        <KpiCard label="Room-nights sold" value={formatNumber(cur.roomNights)} deltaPct={variancePercent(cur.roomNights, cmp?.roomNights)} />
      </div>

      <ExportableCard
        title="Monthly performance"
        description={`Room revenue (bars) and occupancy (line) by month, ${fromY === toY ? fromY : `${fromY}–${toY}`}.`}
        fileName={`analytics-trend-${filter.property}-${filter.year}`}
      >
        {trend.length > 0 ? <MonthlyTrendChart data={trend} /> : <p className="text-sm text-muted-foreground">No monthly data.</p>}
      </ExportableCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <ExportableCard
          title="Channel mix"
          description="Share of room-nights by booking channel."
          fileName={`analytics-channels-${filter.property}-${filter.year}`}
        >
          {channelDonut.length > 0 ? <RevenueMixChart data={channelDonut} valueFormat="number" /> : <p className="text-sm text-muted-foreground">No channel data.</p>}
        </ExportableCard>

        <ExportableCard
          title="Top source markets"
          description="Guest nationality by room-nights (top 10)."
          fileName={`analytics-markets-${filter.property}-${filter.year}`}
        >
          {marketBars.length > 0 ? <RankedBarChart data={marketBars} valueFormat="number" /> : <p className="text-sm text-muted-foreground">No market data.</p>}
        </ExportableCard>
      </div>

      <ExportableCard
        title="Booking window"
        description={`Lead time from booking to arrival · coverage ${(bw.coverage * 100).toFixed(0)}% (${formatNumber(bw.withLeadTime)} of ${formatNumber(bw.total)})${bw.avgLeadTimeDays != null ? ` · avg ${Math.round(bw.avgLeadTimeDays)} days` : ""}.`}
        fileName={`analytics-booking-window-${filter.property}-${filter.year}`}
      >
        {bw.withLeadTime > 0 ? (
          <LeadTimeChart data={leadTime} />
        ) : (
          <p className="text-sm text-muted-foreground">
            No reservations in range carry a booking date, so lead time can&apos;t be computed.
          </p>
        )}
      </ExportableCard>
    </div>
  );
}
