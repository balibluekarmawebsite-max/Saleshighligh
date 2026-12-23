/**
 * Server-side data access for the Marketing Analytics module. Reads raw
 * `Arrival` rows from Postgres and maps them onto the in-memory `ArrivalRecord`
 * shape that every calculation consumes. Pages call `loadForFilter` once, then
 * run the pure functions in `./calculations`.
 *
 * The filter model (property / year / month / custom range / compare) and all
 * range resolution live in the pure, DB-free `./filter` module and are
 * re-exported here so pages keep importing from `@/lib/analytics/data`.
 */

import { prisma } from "@/lib/prisma";
import type { ArrivalRecord } from "@/lib/analytics/types";
import type { Channel } from "@/lib/analytics/constants";
import type { DateRange } from "@/lib/analytics/calculations";
import { resolveRange } from "@/lib/analytics/filter";
import type { AnalyticsFilter, AnalyticsProperty } from "@/lib/analytics/filter";
import type { PropertyCode } from "@/lib/constants";

export {
  ANALYTICS_MIN_YEAR,
  analyticsYearOptions,
  compareCaption,
  customRange,
  filterRangeLabel,
  MONTH_LABELS,
  normalizeIsoDate,
  parseAnalyticsFilter,
  propertyLabel,
} from "@/lib/analytics/filter";
export type { AnalyticsFilter, AnalyticsProperty };
export type { AnalyticsCompare, ResolvedRange } from "@/lib/analytics/filter";

function toRecord(row: {
  propertyCode: string;
  reservationNumber: string;
  arrivalDate: Date;
  departureDate: Date | null;
  nights: number;
  physicalRooms: number;
  nightlyRate: { toNumber(): number };
  guests: number | null;
  roomCode: string;
  roomCodeMapped: boolean;
  countryCode: string | null;
  countryName: string;
  agentName: string | null;
  channel: string;
  channelDetail: string | null;
  reservationStatus: string | null;
  bookingDate: Date | null;
  leadTimeDays: number | null;
  sourceSheet: string | null;
}): ArrivalRecord {
  return {
    propertyCode: row.propertyCode as PropertyCode,
    reservationNumber: row.reservationNumber,
    arrivalDate: row.arrivalDate,
    departureDate: row.departureDate,
    nights: row.nights,
    physicalRooms: row.physicalRooms,
    nightlyRate: row.nightlyRate.toNumber(),
    guests: row.guests,
    roomCode: row.roomCode,
    roomCodeMapped: row.roomCodeMapped,
    countryCode: row.countryCode,
    countryName: row.countryName,
    agentName: row.agentName,
    channel: row.channel as Channel,
    channelDetail: row.channelDetail,
    reservationStatus: row.reservationStatus,
    bookingDate: row.bookingDate,
    leadTimeDays: row.leadTimeDays,
    sourceSheet: row.sourceSheet,
  };
}

/** Load every arrival for a property (or all properties for GROUP). */
export async function loadArrivals(property: AnalyticsProperty): Promise<ArrivalRecord[]> {
  const rows = await prisma.arrival.findMany({
    where: property === "GROUP" ? undefined : { propertyCode: property },
    orderBy: { arrivalDate: "asc" },
  });
  return rows.map(toRecord);
}

/** How many arrival rows exist in total (cheap existence check for the UI). */
export async function arrivalCount(): Promise<number> {
  return prisma.arrival.count();
}

export interface LoadedFilter {
  filter: AnalyticsFilter;
  records: ArrivalRecord[];
  /** Range for the selected period (year / month / custom range / full history). */
  range: DateRange;
  /** Comparison range (null when year = "all" or no prior data). */
  prevRange: DateRange | null;
  /** Years actually present in the loaded records, newest first. */
  presentYears: number[];
}

/** Resolve a filter into records + the active/comparison date ranges. */
export async function loadForFilter(filter: AnalyticsFilter): Promise<LoadedFilter> {
  const records = await loadArrivals(filter.property);
  const presentYears = [...new Set(records.map((r) => r.arrivalDate.getUTCFullYear()))].sort((a, b) => b - a);
  const { range, prevRange } = resolveRange(filter, presentYears);
  return { filter, records, range, prevRange, presentYears };
}
