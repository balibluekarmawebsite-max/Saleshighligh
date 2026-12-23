/**
 * Pure derived metrics for the Marketing Analytics module. Nothing here is
 * persisted — every function takes `ArrivalRecord[]` and returns computed
 * figures, so it unit-tests with plain objects.
 *
 * Two bases are used deliberately:
 *  - OCCUPANCY / ADR / RevPAR / room-nights are night-ACCURATE: each stay's
 *    nights are allocated to the days they actually fall on, so a stay that
 *    straddles a period boundary is split and occupancy never spills past 100%
 *    from boundary effects.
 *  - Per-reservation splits (channel, nationality, length-of-stay, booking
 *    window, room type) are on an ARRIVAL basis: reservations whose arrival
 *    date is inside the period, counted once with their whole stay — the
 *    natural way to read "of the guests who arrived this period, how do they
 *    split".
 */

import {
  CHANNEL_LABEL,
  CHANNELS,
  LEAD_TIME_BUCKETS,
  leadTimeBucketKey,
  roomCountOf,
  type Channel,
} from "@/lib/analytics/constants";
import type { ArrivalRecord } from "@/lib/analytics/types";
import type { PropertyCode } from "@/lib/constants";
import { losBucket, LOS_ORDER } from "@/lib/sales/guest-arrivals-logic";

const DAY_MS = 86_400_000;

export interface DateRange {
  /** Inclusive start (UTC midnight). */
  start: Date;
  /** Exclusive end (UTC midnight). */
  end: Date;
}

/** Whole-month range [1st, 1st-of-next-month). `month` is 1–12. */
export function monthRange(year: number, month: number): DateRange {
  return { start: new Date(Date.UTC(year, month - 1, 1)), end: new Date(Date.UTC(year, month, 1)) };
}

/** Whole-year range. */
export function yearRange(year: number): DateRange {
  return { start: new Date(Date.UTC(year, 0, 1)), end: new Date(Date.UTC(year + 1, 0, 1)) };
}

/**
 * Shift both endpoints of a range by whole calendar years (delta may be
 * negative). Used to build the "same period, prior year" comparison range for
 * any period shape — a year, a month, or a custom span all shift uniformly.
 */
export function shiftRangeByYears(range: DateRange, delta: number): DateRange {
  const shift = (d: Date) =>
    new Date(Date.UTC(d.getUTCFullYear() + delta, d.getUTCMonth(), d.getUTCDate()));
  return { start: shift(range.start), end: shift(range.end) };
}

/**
 * The equal-length range immediately before `range`: [start − len, start).
 * Used for the "previous period" comparison of a custom date span.
 */
export function precedingRange(range: DateRange): DateRange {
  const len = range.end.getTime() - range.start.getTime();
  return { start: new Date(range.start.getTime() - len), end: new Date(range.start.getTime()) };
}

/** Number of calendar days in a range. */
export function rangeDays(range: DateRange): number {
  return Math.max(0, Math.round((range.end.getTime() - range.start.getTime()) / DAY_MS));
}

/** Room-nights of one stay that fall inside the range, × physical rooms. */
export function allocatedRoomNights(r: ArrivalRecord, range: DateRange): number {
  const stayStart = r.arrivalDate.getTime();
  const stayEnd = stayStart + r.nights * DAY_MS;
  const overlapStart = Math.max(stayStart, range.start.getTime());
  const overlapEnd = Math.min(stayEnd, range.end.getTime());
  const nights = Math.max(0, Math.round((overlapEnd - overlapStart) / DAY_MS));
  return nights * r.physicalRooms;
}

/** Room revenue of one stay attributable to the range (rate × nights-in-range). */
export function allocatedRevenue(r: ArrivalRecord, range: DateRange): number {
  const stayStart = r.arrivalDate.getTime();
  const stayEnd = stayStart + r.nights * DAY_MS;
  const overlapStart = Math.max(stayStart, range.start.getTime());
  const overlapEnd = Math.min(stayEnd, range.end.getTime());
  const nights = Math.max(0, Math.round((overlapEnd - overlapStart) / DAY_MS));
  return nights * r.nightlyRate;
}

function inRange(r: ArrivalRecord, range: DateRange): boolean {
  const t = r.arrivalDate.getTime();
  return t >= range.start.getTime() && t < range.end.getTime();
}

/** Records whose ARRIVAL date is within the range (optionally one property). */
export function arrivalsInRange(
  records: ArrivalRecord[],
  range: DateRange,
  property?: PropertyCode,
): ArrivalRecord[] {
  return records.filter((r) => inRange(r, range) && (!property || r.propertyCode === property));
}

// ─── Occupancy / ADR / RevPAR ────────────────────────────────────────────────

export interface PerformanceMetrics {
  /** Reservations arriving in the range (arrival basis). */
  arrivals: number;
  /** Night-accurate occupied room-nights in the range. */
  roomNights: number;
  /** Physical room-nights available (capacity × days). */
  capacityRoomNights: number;
  /** Occupancy as a ratio 0–1 (roomNights / capacityRoomNights). */
  occupancy: number | null;
  /** Room revenue attributable to the range, IDR. */
  roomRevenue: number;
  /** Average daily rate (revenue / occupied room-nights), IDR. */
  adr: number | null;
  /** Revenue per available room (revenue / capacity room-nights), IDR. */
  revpar: number | null;
  days: number;
}

/**
 * Occupancy / ADR / RevPAR for a property (or the whole group when `property`
 * is omitted) over a range. Occupied room-nights and revenue are night-accurate
 * across the full record set; the arrivals count is arrival-basis.
 */
export function performance(
  records: ArrivalRecord[],
  range: DateRange,
  property?: PropertyCode,
): PerformanceMetrics {
  const days = rangeDays(range);
  let roomNights = 0;
  let roomRevenue = 0;
  for (const r of records) {
    if (property && r.propertyCode !== property) continue;
    roomNights += allocatedRoomNights(r, range);
    roomRevenue += allocatedRevenue(r, range);
  }
  const capacityRoomNights = property
    ? roomCountOf(property) * days
    : (Object.keys(roomCountFor(records)) as PropertyCode[]).reduce((s, c) => s + roomCountOf(c) * days, 0);

  const occupancy = capacityRoomNights > 0 ? roomNights / capacityRoomNights : null;
  const adr = roomNights > 0 ? roomRevenue / roomNights : null;
  const revpar = capacityRoomNights > 0 ? roomRevenue / capacityRoomNights : null;

  return {
    arrivals: arrivalsInRange(records, range, property).length,
    roomNights,
    capacityRoomNights,
    occupancy,
    roomRevenue,
    adr,
    revpar,
    days,
  };
}

/** The set of property codes present in the records (for group capacity). */
function roomCountFor(records: ArrivalRecord[]): Partial<Record<PropertyCode, true>> {
  const set: Partial<Record<PropertyCode, true>> = {};
  for (const r of records) set[r.propertyCode] = true;
  return set;
}

// ─── Channel mix ─────────────────────────────────────────────────────────────

export interface ChannelStat {
  channel: Channel;
  label: string;
  arrivals: number;
  roomNights: number;
  revenue: number;
  /** Share of room-nights, 0–1. */
  share: number;
}

export function channelMix(records: ArrivalRecord[], range: DateRange, property?: PropertyCode): ChannelStat[] {
  const rows = arrivalsInRange(records, range, property);
  const agg = new Map<Channel, { arrivals: number; roomNights: number; revenue: number }>();
  for (const c of CHANNELS) agg.set(c, { arrivals: 0, roomNights: 0, revenue: 0 });
  let totalNights = 0;
  for (const r of rows) {
    const a = agg.get(r.channel)!;
    const rn = r.nights * r.physicalRooms;
    a.arrivals += 1;
    a.roomNights += rn;
    a.revenue += r.nightlyRate * r.nights;
    totalNights += rn;
  }
  return CHANNELS.map((channel) => {
    const a = agg.get(channel)!;
    return {
      channel,
      label: CHANNEL_LABEL[channel],
      arrivals: a.arrivals,
      roomNights: a.roomNights,
      revenue: a.revenue,
      share: totalNights > 0 ? a.roomNights / totalNights : 0,
    };
  }).filter((c) => c.arrivals > 0);
}

/** Finer breakdown by channel detail (e.g. individual OTAs), top N by nights. */
export function channelDetailMix(
  records: ArrivalRecord[],
  range: DateRange,
  property?: PropertyCode,
  topN = 12,
): { detail: string; channel: Channel; arrivals: number; roomNights: number; revenue: number }[] {
  const rows = arrivalsInRange(records, range, property);
  const agg = new Map<string, { channel: Channel; arrivals: number; roomNights: number; revenue: number }>();
  for (const r of rows) {
    const key = r.channelDetail ?? r.agentName ?? "Unknown";
    const a = agg.get(key) ?? { channel: r.channel, arrivals: 0, roomNights: 0, revenue: 0 };
    a.arrivals += 1;
    a.roomNights += r.nights * r.physicalRooms;
    a.revenue += r.nightlyRate * r.nights;
    agg.set(key, a);
  }
  return [...agg.entries()]
    .map(([detail, a]) => ({ detail, ...a }))
    .sort((x, y) => y.roomNights - x.roomNights)
    .slice(0, topN);
}

// ─── Nationality ─────────────────────────────────────────────────────────────

export interface NationalityStat {
  countryCode: string | null;
  countryName: string;
  arrivals: number;
  roomNights: number;
  guests: number | null;
  share: number;
}

export function nationalityMix(
  records: ArrivalRecord[],
  range: DateRange,
  property?: PropertyCode,
): NationalityStat[] {
  const rows = arrivalsInRange(records, range, property);
  const agg = new Map<string, { countryCode: string | null; countryName: string; arrivals: number; roomNights: number; guests: number; guestsKnown: boolean }>();
  let totalNights = 0;
  for (const r of rows) {
    const key = r.countryCode ? `C:${r.countryCode}` : `N:${r.countryName.toLowerCase()}`;
    const a = agg.get(key) ?? { countryCode: r.countryCode, countryName: r.countryName, arrivals: 0, roomNights: 0, guests: 0, guestsKnown: false };
    const rn = r.nights * r.physicalRooms;
    a.arrivals += 1;
    a.roomNights += rn;
    if (r.guests != null) { a.guests += r.guests; a.guestsKnown = true; }
    agg.set(key, a);
    totalNights += rn;
  }
  return [...agg.values()]
    .map((a) => ({
      countryCode: a.countryCode,
      countryName: a.countryName,
      arrivals: a.arrivals,
      roomNights: a.roomNights,
      guests: a.guestsKnown ? a.guests : null,
      share: totalNights > 0 ? a.roomNights / totalNights : 0,
    }))
    .sort((x, y) => y.roomNights - x.roomNights);
}

// ─── Length of stay ──────────────────────────────────────────────────────────

export interface LosStat {
  bucket: string;
  arrivals: number;
  roomNights: number;
  share: number;
}

export function lengthOfStay(records: ArrivalRecord[], range: DateRange, property?: PropertyCode): LosStat[] {
  const rows = arrivalsInRange(records, range, property);
  const agg = new Map<string, { arrivals: number; roomNights: number }>();
  for (const b of LOS_ORDER) agg.set(b, { arrivals: 0, roomNights: 0 });
  let total = 0;
  for (const r of rows) {
    const b = losBucket(r.nights);
    const a = agg.get(b)!;
    a.arrivals += 1;
    a.roomNights += r.nights * r.physicalRooms;
    total += 1;
  }
  return LOS_ORDER.map((bucket) => {
    const a = agg.get(bucket)!;
    return { bucket, arrivals: a.arrivals, roomNights: a.roomNights, share: total > 0 ? a.arrivals / total : 0 };
  });
}

/** Mean nights per reservation (arrival basis). */
export function averageLengthOfStay(records: ArrivalRecord[], range: DateRange, property?: PropertyCode): number | null {
  const rows = arrivalsInRange(records, range, property);
  if (rows.length === 0) return null;
  return rows.reduce((s, r) => s + r.nights, 0) / rows.length;
}

// ─── Booking window (lead time) ──────────────────────────────────────────────

export interface BookingWindowStat {
  key: string;
  label: string;
  arrivals: number;
  /** Mean ADR of this bucket, IDR. */
  adr: number | null;
  share: number;
}

export interface BookingWindowResult {
  buckets: BookingWindowStat[];
  /** Reservations with a known booking date (lead time computable). */
  withLeadTime: number;
  /** Total reservations in range. */
  total: number;
  /** Coverage = withLeadTime / total, 0–1. */
  coverage: number;
  /** Mean lead time in days across reservations with a known booking date. */
  avgLeadTimeDays: number | null;
}

export function bookingWindow(records: ArrivalRecord[], range: DateRange, property?: PropertyCode): BookingWindowResult {
  const rows = arrivalsInRange(records, range, property);
  const agg = new Map<string, { arrivals: number; rateSum: number; rateNights: number }>();
  for (const b of LEAD_TIME_BUCKETS) agg.set(b.key, { arrivals: 0, rateSum: 0, rateNights: 0 });
  let withLeadTime = 0;
  let leadSum = 0;
  for (const r of rows) {
    if (r.leadTimeDays == null) continue;
    withLeadTime += 1;
    leadSum += r.leadTimeDays;
    const a = agg.get(leadTimeBucketKey(r.leadTimeDays))!;
    a.arrivals += 1;
    a.rateSum += r.nightlyRate * r.nights;
    a.rateNights += r.nights;
  }
  const buckets = LEAD_TIME_BUCKETS.map((b) => {
    const a = agg.get(b.key)!;
    return {
      key: b.key,
      label: b.label,
      arrivals: a.arrivals,
      adr: a.rateNights > 0 ? a.rateSum / a.rateNights : null,
      share: withLeadTime > 0 ? a.arrivals / withLeadTime : 0,
    };
  });
  return {
    buckets,
    withLeadTime,
    total: rows.length,
    coverage: rows.length > 0 ? withLeadTime / rows.length : 0,
    avgLeadTimeDays: withLeadTime > 0 ? leadSum / withLeadTime : null,
  };
}

// ─── Room type ───────────────────────────────────────────────────────────────

export interface RoomTypeStat {
  roomCode: string;
  mapped: boolean;
  arrivals: number;
  roomNights: number;
  revenue: number;
  adr: number | null;
}

export function roomTypeMix(records: ArrivalRecord[], range: DateRange, property?: PropertyCode): RoomTypeStat[] {
  const rows = arrivalsInRange(records, range, property);
  const agg = new Map<string, { mapped: boolean; arrivals: number; roomNights: number; revenue: number }>();
  for (const r of rows) {
    const a = agg.get(r.roomCode) ?? { mapped: r.roomCodeMapped, arrivals: 0, roomNights: 0, revenue: 0 };
    a.arrivals += 1;
    a.roomNights += r.nights * r.physicalRooms;
    a.revenue += r.nightlyRate * r.nights;
    agg.set(r.roomCode, a);
  }
  return [...agg.entries()]
    .map(([roomCode, a]) => ({
      roomCode,
      mapped: a.mapped,
      arrivals: a.arrivals,
      roomNights: a.roomNights,
      revenue: a.revenue,
      adr: a.roomNights > 0 ? a.revenue / a.roomNights : null,
    }))
    .sort((x, y) => y.revenue - x.revenue);
}

// ─── Seasonality (month × metric) ────────────────────────────────────────────

export interface MonthlyPoint {
  year: number;
  month: number;
  arrivals: number;
  roomNights: number;
  roomRevenue: number;
  occupancy: number | null;
  adr: number | null;
}

/**
 * Monthly time series across [fromYear-01 … toYear-12], one point per month,
 * occupancy night-accurate. Useful for the seasonality heatmap and trend lines.
 */
export function monthlySeries(
  records: ArrivalRecord[],
  fromYear: number,
  toYear: number,
  property?: PropertyCode,
): MonthlyPoint[] {
  const out: MonthlyPoint[] = [];
  for (let y = fromYear; y <= toYear; y++) {
    for (let m = 1; m <= 12; m++) {
      const range = monthRange(y, m);
      const perf = performance(records, range, property);
      out.push({
        year: y,
        month: m,
        arrivals: perf.arrivals,
        roomNights: perf.roomNights,
        roomRevenue: perf.roomRevenue,
        occupancy: perf.occupancy,
        adr: perf.adr,
      });
    }
  }
  return out;
}

/** Average occupancy by calendar month (1–12) across all years, for seasonality. */
export function occupancyByCalendarMonth(
  records: ArrivalRecord[],
  property?: PropertyCode,
): { month: number; occupancy: number | null; arrivals: number }[] {
  const years = new Set<number>();
  for (const r of records) {
    if (property && r.propertyCode !== property) continue;
    years.add(r.arrivalDate.getUTCFullYear());
  }
  const out: { month: number; occupancy: number | null; arrivals: number }[] = [];
  for (let m = 1; m <= 12; m++) {
    let roomNights = 0;
    let capacity = 0;
    let arrivals = 0;
    for (const y of years) {
      const range = monthRange(y, m);
      const perf = performance(records, range, property);
      roomNights += perf.roomNights;
      capacity += perf.capacityRoomNights;
      arrivals += perf.arrivals;
    }
    out.push({ month: m, occupancy: capacity > 0 ? roomNights / capacity : null, arrivals });
  }
  return out;
}

// ─── Day-of-week patterns ────────────────────────────────────────────────────

/** getUTCDay() values in Monday-first display order. */
const WEEKDAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const WEEKDAY_LABEL: Record<number, string> = {
  0: "Sun",
  1: "Mon",
  2: "Tue",
  3: "Wed",
  4: "Thu",
  5: "Fri",
  6: "Sat",
};
/** Weekend nights: Friday and Saturday. */
const WEEKEND_DAYS = new Set([5, 6]);

export interface WeekdayStat {
  /** getUTCDay() value (0 = Sun … 6 = Sat). */
  weekday: number;
  label: string;
  /** Night-accurate occupied room-nights falling on this weekday. */
  roomNights: number;
  /** Available room-nights on this weekday (occurrences × rooms). */
  capacityRoomNights: number;
  /** Occupancy as a ratio 0–1. */
  occupancy: number | null;
  /** Revenue attributable to this weekday's nights, IDR. */
  revenue: number;
  /** ADR on this weekday (revenue / room-nights), IDR. */
  adr: number | null;
  isWeekend: boolean;
}

/**
 * Occupied room-nights by day of week, night-accurate: every night of every
 * stay is attributed to the weekday it falls on (within the range), mirroring
 * `allocatedRoomNights` / `allocatedRevenue` — room-nights count physical rooms,
 * revenue counts the nightly rate (not × rooms). Capacity is the number of each
 * weekday in the range × the room count, so occupancy is comparable across days.
 * Returned Monday-first.
 */
export function roomNightsByWeekday(
  records: ArrivalRecord[],
  range: DateRange,
  property?: PropertyCode,
): WeekdayStat[] {
  const nights: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  const revenue: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  const startMs = range.start.getTime();
  const endMs = range.end.getTime();

  for (const r of records) {
    if (property && r.propertyCode !== property) continue;
    const stayStart = r.arrivalDate.getTime();
    for (let k = 0; k < r.nights; k++) {
      const t = stayStart + k * DAY_MS;
      if (t < startMs || t >= endMs) continue;
      const wd = new Date(t).getUTCDay();
      nights[wd]! += r.physicalRooms;
      revenue[wd]! += r.nightlyRate;
    }
  }

  // Available weekday-occurrences in the range × room capacity.
  const capDays: Record<number, number> = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  for (let t = startMs; t < endMs; t += DAY_MS) {
    capDays[new Date(t).getUTCDay()]! += 1;
  }
  const rooms = property
    ? roomCountOf(property)
    : (Object.keys(roomCountFor(records)) as PropertyCode[]).reduce((s, c) => s + roomCountOf(c), 0);

  return WEEKDAY_ORDER.map((wd) => {
    const roomNights = nights[wd]!;
    const capacityRoomNights = capDays[wd]! * rooms;
    const rev = revenue[wd]!;
    return {
      weekday: wd,
      label: WEEKDAY_LABEL[wd]!,
      roomNights,
      capacityRoomNights,
      occupancy: capacityRoomNights > 0 ? roomNights / capacityRoomNights : null,
      revenue: rev,
      adr: roomNights > 0 ? rev / roomNights : null,
      isWeekend: WEEKEND_DAYS.has(wd),
    };
  });
}

// ─── Data quality ────────────────────────────────────────────────────────────

export interface DataQualitySummary {
  totalRecords: number;
  byProperty: { property: PropertyCode; records: number }[];
  /** Records whose room code didn't map to a capacity code. */
  unmappedRoomCodes: { property: PropertyCode; roomCode: string; records: number }[];
  /** Records with no resolved nationality. */
  unknownNationality: number;
  /** Booking-window coverage (records with a booking date), 0–1. */
  leadTimeCoverage: number;
  /** Records with a zero/absent room rate. */
  zeroRate: number;
  /** Earliest / latest arrival date seen. */
  dateRange: { min: string | null; max: string | null };
}

export function dataQuality(records: ArrivalRecord[]): DataQualitySummary {
  const byProperty = new Map<PropertyCode, number>();
  const unmapped = new Map<string, { property: PropertyCode; roomCode: string; records: number }>();
  let unknownNationality = 0;
  let withLead = 0;
  let zeroRate = 0;
  let min: number | null = null;
  let max: number | null = null;

  for (const r of records) {
    byProperty.set(r.propertyCode, (byProperty.get(r.propertyCode) ?? 0) + 1);
    if (!r.roomCodeMapped) {
      const key = `${r.propertyCode}|${r.roomCode}`;
      const u = unmapped.get(key) ?? { property: r.propertyCode, roomCode: r.roomCode, records: 0 };
      u.records += 1;
      unmapped.set(key, u);
    }
    if (!r.countryCode) unknownNationality += 1;
    if (r.leadTimeDays != null) withLead += 1;
    if (!r.nightlyRate) zeroRate += 1;
    const t = r.arrivalDate.getTime();
    if (min == null || t < min) min = t;
    if (max == null || t > max) max = t;
  }

  return {
    totalRecords: records.length,
    byProperty: [...byProperty.entries()].map(([property, n]) => ({ property, records: n })),
    unmappedRoomCodes: [...unmapped.values()].sort((a, b) => b.records - a.records),
    unknownNationality,
    leadTimeCoverage: records.length > 0 ? withLead / records.length : 0,
    zeroRate,
    dateRange: {
      min: min != null ? new Date(min).toISOString().slice(0, 10) : null,
      max: max != null ? new Date(max).toISOString().slice(0, 10) : null,
    },
  };
}
