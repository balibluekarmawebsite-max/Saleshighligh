import { EmptyState } from "@/components/dashboard/empty-state";
import { ExportableCard } from "@/components/dashboard/exportable-card";
import { SectionCard } from "@/components/dashboard/section-card";
import { LosChart, type LosDatum } from "@/components/charts/los-chart";
import { LeadTimeChart } from "@/components/analytics/charts/lead-time-chart";
import { RankedBarChart } from "@/components/analytics/charts/ranked-bar-chart";
import {
  averageLengthOfStay,
  bookingWindow,
  lengthOfStay,
  roomTypeMix,
} from "@/lib/analytics/calculations";
import { UNMAPPED_ROOM_CODE } from "@/lib/analytics/constants";
import {
  compareCaption,
  filterRangeLabel,
  loadForFilter,
  parseAnalyticsFilter,
  propertyLabel,
} from "@/lib/analytics/data";
import { formatIDR, formatNumber } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AnalyticsProductPage({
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
        <EmptyState title="No arrival data yet" message="Import the VHP arrival list to see room types and stay patterns." />
      </div>
    );
  }

  const roomTypes = roomTypeMix(records, range, prop);
  const los = lengthOfStay(records, range, prop);
  const prevLos = prevRange ? lengthOfStay(records, prevRange, prop) : null;
  const prevByBucket = new Map((prevLos ?? []).map((b) => [b.bucket, b.roomNights]));
  const avgLos = averageLengthOfStay(records, range, prop);
  const bw = bookingWindow(records, range, prop);

  const roomTypeBars = roomTypes
    .slice(0, 12)
    .map((r) => ({ label: r.roomCode === UNMAPPED_ROOM_CODE ? "Unmapped" : r.roomCode, value: r.revenue }));

  const losData: LosDatum[] = los.map((b) => ({
    bucket: b.bucket,
    thisYear: b.roomNights,
    lastYear: prevLos ? (prevByBucket.get(b.bucket) ?? 0) : null,
  }));

  const leadTime = bw.buckets.map((b) => ({ bucket: b.label, share: b.share * 100, adr: b.adr }));
  const hasLegacy = roomTypes.some((r) => !r.mapped && r.roomCode !== UNMAPPED_ROOM_CODE);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <p className="text-sm text-muted-foreground">
        {propertyLabel(filter.property)} · {filterRangeLabel(filter)}
        {avgLos != null ? ` · avg stay ${avgLos.toFixed(1)} nights` : ""}
      </p>

      <ExportableCard
        title="Room-type revenue"
        description="Room revenue by PMS room code (top 12)."
        fileName={`analytics-room-types-${filter.property}-${filter.year}`}
      >
        <RankedBarChart data={roomTypeBars} valueFormat="idr" labelWidth={110} />
      </ExportableCard>

      <SectionCard
        title="Room types"
        description="By revenue. Known codes outside the confirmed capacity list are flagged legacy; unrecognised codes are pooled as Unmapped — both still count at property level."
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
                    {!r.mapped && r.roomCode !== UNMAPPED_ROOM_CODE && (
                      <span className="ml-2 rounded bg-secondary px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                        legacy
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatNumber(r.arrivals)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatNumber(r.roomNights)}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatIDR(r.revenue)}</td>
                  <td className="py-2 text-right tabular-nums">{formatIDR(r.adr)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {hasLegacy && (
          <p className="mt-4 text-xs text-muted-foreground">
            Legacy codes await a confirmed room-type mapping — see the Data Quality page.
          </p>
        )}
      </SectionCard>

      <div className="grid gap-6 lg:grid-cols-2">
        <ExportableCard
          title="Length of stay"
          description={prevLos ? `Room-nights by nights bucket, current ${compareCaption(filter)}.` : "Room-nights by nights bucket."}
          fileName={`analytics-los-${filter.property}-${filter.year}`}
        >
          <LosChart data={losData} />
        </ExportableCard>

        <ExportableCard
          title="Booking window"
          description={`Lead time to arrival · coverage ${(bw.coverage * 100).toFixed(0)}%${bw.avgLeadTimeDays != null ? ` · avg ${Math.round(bw.avgLeadTimeDays)} days` : ""}.`}
          fileName={`analytics-lead-time-${filter.property}-${filter.year}`}
        >
          {bw.withLeadTime > 0 ? (
            <LeadTimeChart data={leadTime} />
          ) : (
            <p className="text-sm text-muted-foreground">No booking dates in range.</p>
          )}
        </ExportableCard>
      </div>
    </div>
  );
}
