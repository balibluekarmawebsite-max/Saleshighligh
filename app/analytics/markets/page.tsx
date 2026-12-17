import { EmptyState } from "@/components/dashboard/empty-state";
import { ExportableCard } from "@/components/dashboard/exportable-card";
import { SectionCard } from "@/components/dashboard/section-card";
import { NationalityMap } from "@/components/charts/nationality-map";
import { RankedBarChart } from "@/components/analytics/charts/ranked-bar-chart";
import { nationalityMix } from "@/lib/analytics/calculations";
import {
  filterRangeLabel,
  loadForFilter,
  parseAnalyticsFilter,
  propertyLabel,
} from "@/lib/analytics/data";
import { formatNumber } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AnalyticsMarketsPage({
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
        <EmptyState title="No arrival data yet" message="Import the VHP arrival list to see source markets." />
      </div>
    );
  }

  const nat = nationalityMix(records, range, prop);
  const totalNights = nat.reduce((s, n) => s + n.roomNights, 0);
  const totalArrivals = nat.reduce((s, n) => s + n.arrivals, 0);

  const mapData = nat.map((n) => ({
    countryCode: n.countryCode,
    countryName: n.countryName,
    roomNights: n.roomNights,
    sharePct: n.share * 100,
  }));
  const topBars = nat.slice(0, 15).map((n) => ({ label: n.countryName, value: n.roomNights }));

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <p className="text-sm text-muted-foreground">
        {propertyLabel(filter.property)} · {filterRangeLabel(filter)} · {nat.length} markets ·{" "}
        {formatNumber(totalArrivals)} arrivals
      </p>

      <ExportableCard
        title="Source markets"
        description="Room-nights by guest nationality — darker is stronger."
        fileName={`analytics-markets-map-${filter.property}-${filter.year}`}
      >
        <NationalityMap data={mapData} selectedCode={null} />
      </ExportableCard>

      <ExportableCard
        title="Top 15 markets"
        description="By room-nights."
        fileName={`analytics-markets-top15-${filter.property}-${filter.year}`}
      >
        <RankedBarChart data={topBars} valueFormat="number" />
      </ExportableCard>

      <SectionCard title="All markets" description="Ranked by room-nights.">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 pr-4 font-medium">#</th>
                <th className="py-2 pr-4 font-medium">Market</th>
                <th className="py-2 pr-4 text-right font-medium">Arrivals</th>
                <th className="py-2 pr-4 text-right font-medium">Room-nights</th>
                <th className="py-2 pr-4 text-right font-medium">Share</th>
                <th className="py-2 text-right font-medium">Guests</th>
              </tr>
            </thead>
            <tbody>
              {nat.map((n, i) => (
                <tr key={`${n.countryCode ?? n.countryName}`} className="border-b border-border/50">
                  <td className="py-2 pr-4 tabular-nums text-muted-foreground">{i + 1}</td>
                  <td className="py-2 pr-4 font-medium text-foreground">{n.countryName}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatNumber(n.arrivals)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatNumber(n.roomNights)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{(n.share * 100).toFixed(1)}%</td>
                  <td className="py-2 text-right tabular-nums">{n.guests != null ? formatNumber(n.guests) : "—"}</td>
                </tr>
              ))}
              <tr className="font-semibold text-foreground">
                <td className="py-2 pr-4" />
                <td className="py-2 pr-4">Total</td>
                <td className="py-2 pr-4 text-right tabular-nums">{formatNumber(totalArrivals)}</td>
                <td className="py-2 pr-4 text-right tabular-nums">{formatNumber(totalNights)}</td>
                <td className="py-2 pr-4 text-right tabular-nums">100%</td>
                <td className="py-2" />
              </tr>
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
