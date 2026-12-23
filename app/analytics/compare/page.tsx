import { EmptyState } from "@/components/dashboard/empty-state";
import { ExportableCard } from "@/components/dashboard/exportable-card";
import { SectionCard } from "@/components/dashboard/section-card";
import { GroupGroupedBar } from "@/components/charts/group-grouped-bar";
import { RankedBarChart } from "@/components/analytics/charts/ranked-bar-chart";
import {
  PropertyComparisonMatrix,
  type CompareMetricRow,
} from "@/components/analytics/property-comparison-matrix";
import { channelMix, performance } from "@/lib/analytics/calculations";
import {
  filterRangeLabel,
  loadForFilter,
  parseAnalyticsFilter,
} from "@/lib/analytics/data";
import { PROPERTY_BY_CODE, type PropertyCode } from "@/lib/constants";

export const dynamic = "force-dynamic";

export default async function AnalyticsComparePage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const filter = parseAnalyticsFilter(searchParams);
  // Comparison is inherently cross-property: always load all three, but respect
  // the selected period (year / month / custom range). The property switcher
  // only drives which column is highlighted.
  const { records, range } = await loadForFilter({ ...filter, property: "GROUP" });

  if (records.length === 0) {
    return (
      <div className="mx-auto max-w-6xl">
        <EmptyState title="No arrival data yet" message="Import the VHP arrival list to compare properties." />
      </div>
    );
  }

  const codes = Object.keys(PROPERTY_BY_CODE) as PropertyCode[];
  const columns = codes.map((code) => ({ code, name: PROPERTY_BY_CODE[code].name }));
  const highlightCode = filter.property === "GROUP" ? null : filter.property;

  const perf = codes.map((code) => performance(records, range, code));
  const group = performance(records, range, undefined);

  const metrics: CompareMetricRow[] = [
    { label: "Occupancy", format: "ratio", perProperty: perf.map((p) => p.occupancy), group: group.occupancy },
    { label: "ADR", format: "idr", perProperty: perf.map((p) => p.adr), group: group.adr },
    { label: "RevPAR", format: "idr", perProperty: perf.map((p) => p.revpar), group: group.revpar },
    { label: "Room revenue", format: "idr", perProperty: perf.map((p) => p.roomRevenue), group: group.roomRevenue },
    { label: "Arrivals", format: "number", perProperty: perf.map((p) => p.arrivals), group: group.arrivals },
    { label: "Room-nights", format: "number", perProperty: perf.map((p) => p.roomNights), group: group.roomNights },
  ];

  const occBars = perf.map((p, i) => ({
    label: codes[i]!,
    value: p.occupancy != null ? p.occupancy * 100 : 0,
  }));
  const revparBars = perf.map((p, i) => ({ label: codes[i]!, value: p.revpar ?? 0 }));

  // Channel-mix share % by property. channelMix drops zero-arrival channels, so
  // per-property arrays can differ in length/order from the group's. Key each
  // property's shares by channel and read them back in the group's channel order
  // (never by array index) so a property missing a channel can't shift the rest.
  const groupChannels = channelMix(records, range, undefined);
  const channelCategories = groupChannels.map((c) => c.label);
  const channelKeys = groupChannels.map((c) => c.channel);
  const channelSeries = codes.map((code) => {
    const mix = new Map(channelMix(records, range, code).map((c) => [c.channel, c.share * 100] as const));
    return {
      code,
      name: PROPERTY_BY_CODE[code].name,
      values: channelKeys.map((ch) => mix.get(ch) ?? 0),
    };
  });

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <p className="text-sm text-muted-foreground">
        All properties compared · {filterRangeLabel(filter)}
        {highlightCode ? ` · ${PROPERTY_BY_CODE[highlightCode].name} highlighted` : ""}
      </p>

      <SectionCard
        title="Property comparison"
        description="Each metric is shaded so the leading property reads darkest; occupancy/ADR/RevPAR compare performance, revenue and counts compare volume. The final column is the blended group total."
      >
        <PropertyComparisonMatrix columns={columns} metrics={metrics} highlightCode={highlightCode} />
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <ExportableCard
          title="Occupancy by property"
          description="Night-accurate occupancy for the period."
          fileName={`analytics-compare-occupancy-${filter.year}`}
        >
          <RankedBarChart data={occBars} valueFormat="pct" color="#0F4C5C" labelWidth={64} />
        </ExportableCard>
        <ExportableCard
          title="RevPAR by property"
          description="Revenue per available room — size-independent earning power."
          fileName={`analytics-compare-revpar-${filter.year}`}
        >
          <RankedBarChart data={revparBars} valueFormat="idr" color="#C9A227" labelWidth={64} />
        </ExportableCard>
      </div>

      <ExportableCard
        title="Channel mix by property"
        description="Share of room-nights by booking channel, per property — spot which property leans most on OTAs vs direct."
        fileName={`analytics-compare-channels-${filter.year}`}
      >
        <GroupGroupedBar categories={channelCategories} series={channelSeries} />
      </ExportableCard>
    </div>
  );
}
