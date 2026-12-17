import { EmptyState } from "@/components/dashboard/empty-state";
import { ExportableCard } from "@/components/dashboard/exportable-card";
import { SectionCard } from "@/components/dashboard/section-card";
import { RevenueMixChart } from "@/components/charts/revenue-mix-chart";
import { RankedBarChart } from "@/components/analytics/charts/ranked-bar-chart";
import { channelDetailMix, channelMix } from "@/lib/analytics/calculations";
import {
  filterRangeLabel,
  loadForFilter,
  parseAnalyticsFilter,
  propertyLabel,
} from "@/lib/analytics/data";
import { formatIDR, formatIDRCompact, formatNumber } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AnalyticsChannelsPage({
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
        <EmptyState title="No arrival data yet" message="Import the VHP arrival list to see channel performance." />
      </div>
    );
  }

  const channel = channelMix(records, range, prop);
  const detail = channelDetailMix(records, range, prop, 15);
  const totalNights = channel.reduce((s, c) => s + c.roomNights, 0);
  const totalRevenue = channel.reduce((s, c) => s + c.revenue, 0);

  const channelDonut = channel.map((c) => ({ label: c.label, value: c.roomNights }));
  const sourceBars = detail.slice(0, 12).map((d) => ({ label: d.detail, value: d.roomNights }));

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <p className="text-sm text-muted-foreground">
        {propertyLabel(filter.property)} · {filterRangeLabel(filter)} · channels derived from the booking agent
      </p>

      <div className="grid gap-6 lg:grid-cols-2">
        <ExportableCard
          title="Channel mix"
          description="Share of room-nights."
          fileName={`analytics-channel-mix-${filter.property}-${filter.year}`}
        >
          <RevenueMixChart data={channelDonut} valueFormat="number" />
        </ExportableCard>

        <SectionCard title="Channel detail" description="Reservations, room-nights, revenue and ADR by channel.">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Channel</th>
                  <th className="py-2 pr-4 text-right font-medium">Res.</th>
                  <th className="py-2 pr-4 text-right font-medium">Room-nights</th>
                  <th className="py-2 pr-4 text-right font-medium">Revenue</th>
                  <th className="py-2 text-right font-medium">ADR</th>
                </tr>
              </thead>
              <tbody>
                {channel.map((c) => (
                  <tr key={c.channel} className="border-b border-border/50">
                    <td className="py-2 pr-4 font-medium text-foreground">{c.label}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{formatNumber(c.arrivals)}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{formatNumber(c.roomNights)}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{formatIDRCompact(c.revenue)}</td>
                    <td className="py-2 text-right tabular-nums">{formatIDR(c.roomNights > 0 ? c.revenue / c.roomNights : null)}</td>
                  </tr>
                ))}
                <tr className="font-semibold text-foreground">
                  <td className="py-2 pr-4">Total</td>
                  <td className="py-2 pr-4" />
                  <td className="py-2 pr-4 text-right tabular-nums">{formatNumber(totalNights)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatIDRCompact(totalRevenue)}</td>
                  <td className="py-2 text-right tabular-nums">{formatIDR(totalNights > 0 ? totalRevenue / totalNights : null)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </SectionCard>
      </div>

      <ExportableCard
        title="Top booking sources"
        description="Individual OTAs / agents by room-nights (top 12)."
        fileName={`analytics-sources-${filter.property}-${filter.year}`}
      >
        <RankedBarChart data={sourceBars} valueFormat="number" labelWidth={150} />
      </ExportableCard>

      <SectionCard title="Source detail" description="Reservations, room-nights and ADR by booking source (top 15).">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 pr-4 font-medium">Source</th>
                <th className="py-2 pr-4 font-medium">Channel</th>
                <th className="py-2 pr-4 text-right font-medium">Reservations</th>
                <th className="py-2 pr-4 text-right font-medium">Room-nights</th>
                <th className="py-2 text-right font-medium">ADR</th>
              </tr>
            </thead>
            <tbody>
              {detail.map((d) => (
                <tr key={d.detail} className="border-b border-border/50">
                  <td className="py-2 pr-4 font-medium text-foreground">{d.detail}</td>
                  <td className="py-2 pr-4 text-muted-foreground">{d.channel}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatNumber(d.arrivals)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatNumber(d.roomNights)}</td>
                  <td className="py-2 text-right tabular-nums">
                    {formatIDR(d.roomNights > 0 ? d.revenue / d.roomNights : null)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>
    </div>
  );
}
