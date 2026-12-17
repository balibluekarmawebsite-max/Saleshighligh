import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionCard } from "@/components/dashboard/section-card";
import { MetricBars, type BarRow } from "@/components/analytics/metric-bars";
import {
  averageLengthOfStay,
  bookingWindow,
  lengthOfStay,
  roomTypeMix,
} from "@/lib/analytics/calculations";
import { UNMAPPED_ROOM_CODE } from "@/lib/analytics/constants";
import {
  filterRangeLabel,
  loadForFilter,
  parseAnalyticsFilter,
  propertyLabel,
} from "@/lib/analytics/data";
import { formatIDR, formatIDRCompact, formatNumber } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AnalyticsProductPage({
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
        <EmptyState title="No arrival data yet" message="Import the VHP arrival list to see room types and stay patterns." />
      </div>
    );
  }

  const roomTypes = roomTypeMix(records, range, prop);
  const los = lengthOfStay(records, range, prop);
  const avgLos = averageLengthOfStay(records, range, prop);
  const bw = bookingWindow(records, range, prop);

  const losRows: BarRow[] = los
    .filter((b) => b.arrivals > 0)
    .map((b) => ({
      label: `${b.bucket} night${b.bucket === "1" ? "" : "s"}`,
      weight: b.arrivals,
      valueLabel: `${(b.share * 100).toFixed(1)}%`,
      caption: `${formatNumber(b.arrivals)} reservations`,
    }));

  const hasUnmapped = roomTypes.some((r) => !r.mapped);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <p className="text-sm text-muted-foreground">
        {propertyLabel(filter.property)} · {filterRangeLabel(filter)}
        {avgLos != null ? ` · avg stay ${avgLos.toFixed(1)} nights` : ""}
      </p>

      <SectionCard
        title="Room types"
        description="By revenue. Codes not in the confirmed capacity list are flagged as unmapped (still counted at property level)."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 pr-4 font-medium">Room code</th>
                <th className="py-2 pr-4 text-right font-medium">Reservations</th>
                <th className="py-2 pr-4 text-right font-medium">Room-nights</th>
                <th className="py-2 pr-4 text-right font-medium">Revenue</th>
                <th className="py-2 text-right font-medium">ADR</th>
              </tr>
            </thead>
            <tbody>
              {roomTypes.map((r) => (
                <tr key={r.roomCode} className="border-b border-border/50">
                  <td className="py-2 pr-4 font-medium text-foreground">
                    {r.roomCode === UNMAPPED_ROOM_CODE ? "Unmapped" : r.roomCode}
                    {!r.mapped && (
                      <span className="ml-2 rounded bg-secondary px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                        legacy
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatNumber(r.arrivals)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatNumber(r.roomNights)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatIDRCompact(r.revenue)}</td>
                  <td className="py-2 text-right tabular-nums">{formatIDR(r.adr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {hasUnmapped && (
          <p className="mt-4 text-xs text-muted-foreground">
            Legacy codes await a confirmed room-type mapping — see the Data Quality page.
          </p>
        )}
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Length of stay" description="Distribution of reservations by nights.">
          <MetricBars rows={losRows} />
        </SectionCard>

        <SectionCard
          title="Booking window"
          description={`Lead time to arrival · coverage ${(bw.coverage * 100).toFixed(0)}%${bw.avgLeadTimeDays != null ? ` · avg ${Math.round(bw.avgLeadTimeDays)} days` : ""}.`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Window</th>
                  <th className="py-2 pr-4 text-right font-medium">Reservations</th>
                  <th className="py-2 pr-4 text-right font-medium">Share</th>
                  <th className="py-2 text-right font-medium">ADR</th>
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
      </div>
    </div>
  );
}
