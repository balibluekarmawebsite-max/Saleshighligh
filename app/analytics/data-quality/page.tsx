import { EmptyState } from "@/components/dashboard/empty-state";
import { SectionCard } from "@/components/dashboard/section-card";
import { dataQuality } from "@/lib/analytics/calculations";
import { LEGACY_ROOM_CODES } from "@/lib/analytics/constants";
import { loadForFilter, parseAnalyticsFilter, propertyLabel } from "@/lib/analytics/data";
import { PROPERTY_BY_CODE } from "@/lib/constants";
import { formatNumber } from "@/lib/format";

export const dynamic = "force-dynamic";

export default async function AnalyticsDataQualityPage({
  searchParams,
}: {
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const filter = parseAnalyticsFilter(searchParams);
  const { records } = await loadForFilter(filter);

  if (records.length === 0) {
    return (
      <div className="mx-auto max-w-6xl">
        <EmptyState
          title="No arrival data yet"
          message="Once the VHP arrival list is imported, this page reports coverage, unmapped room codes and known data caveats."
        />
      </div>
    );
  }

  const dq = dataQuality(records);
  const legacyKnown = Object.entries(LEGACY_ROOM_CODES).flatMap(([p, codes]) => codes.map((c) => `${p}:${c}`));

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
        {propertyLabel(filter.property)} · {formatNumber(dq.totalRecords)} reservations ·{" "}
        {dq.dateRange.min} → {dq.dateRange.max}
      </p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stat("Reservations", formatNumber(dq.totalRecords))}
        {stat("Booking-date coverage", `${(dq.leadTimeCoverage * 100).toFixed(0)}%`, "for booking-window analysis")}
        {stat("Unknown nationality", formatNumber(dq.unknownNationality))}
        {stat("Zero / missing rate", formatNumber(dq.zeroRate), "excluded from ADR")}
      </div>

      <SectionCard title="Records by property" description="Capacity is cross-checked against the registered room count.">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="py-2 pr-4 font-medium">Property</th>
                <th className="py-2 pr-4 text-right font-medium">Reservations</th>
                <th className="py-2 text-right font-medium">Rooms</th>
              </tr>
            </thead>
            <tbody>
              {dq.byProperty.map((p) => (
                <tr key={p.property} className="border-b border-border/50">
                  <td className="py-2 pr-4 font-medium text-foreground">
                    {PROPERTY_BY_CODE[p.property].name} ({p.property})
                  </td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatNumber(p.records)}</td>
                  <td className="py-2 text-right tabular-nums">{PROPERTY_BY_CODE[p.property].roomCount}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard
        title="Unmapped room codes"
        description="PMS codes seen in the data that are not in the confirmed capacity list. They still count toward property-level occupancy, but can't be attributed to a room type until mapped."
      >
        {dq.unmappedRoomCodes.length === 0 ? (
          <p className="text-sm text-muted-foreground">Every room code mapped cleanly. ✅</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Property</th>
                  <th className="py-2 pr-4 font-medium">Code</th>
                  <th className="py-2 pr-4 text-right font-medium">Reservations</th>
                  <th className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {dq.unmappedRoomCodes.map((u) => (
                  <tr key={`${u.property}-${u.roomCode}`} className="border-b border-border/50">
                    <td className="py-2 pr-4 text-foreground">{u.property}</td>
                    <td className="py-2 pr-4 font-mono text-foreground">{u.roomCode}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{formatNumber(u.records)}</td>
                    <td className="py-2 text-muted-foreground">
                      {legacyKnown.includes(`${u.property}:${u.roomCode}`)
                        ? "Known legacy code — awaiting mapping"
                        : "New — please confirm"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      <SectionCard title="Known caveats" description="Carried over from the data validation.">
        <ul className="list-disc space-y-2 pl-5 text-sm text-muted-foreground">
          <li>
            <span className="font-medium text-foreground">Booking-window coverage ~78%.</span> Not every historical
            reservation carries a booking (creation) date, so lead-time figures use the subset that does.
          </li>
          <li>
            <span className="font-medium text-foreground">Combining units.</span> Connecting-unit codes occupy two
            physical rooms, but double-occupancy is not yet applied (each reservation counts as one room) — pending
            confirmation of the true two-room codes.
          </li>
          <li>
            <span className="font-medium text-foreground">Sheet month ≠ arrival month.</span> Some VHP sheets list
            arrivals dated outside the sheet&apos;s labelled month; everything here is bucketed by the actual arrival
            date.
          </li>
          <li>
            <span className="font-medium text-foreground">Realized stays only.</span> The arrival list excludes
            cancellations and no-shows, so cancellation and forward-pace metrics need a separate feed.
          </li>
        </ul>
      </SectionCard>
    </div>
  );
}
