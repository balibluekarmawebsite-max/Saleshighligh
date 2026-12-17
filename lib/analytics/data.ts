/**
 * Server-side data access for the Marketing Analytics module. Reads raw
 * `Arrival` rows from Postgres and maps them onto the in-memory `ArrivalRecord`
 * shape that every calculation consumes. Pages call `loadForFilter` once, then
 * run the pure functions in `./calculations`.
 */

import { prisma } from "@/lib/prisma";
import type { ArrivalRecord } from "@/lib/analytics/types";
import type { Channel } from "@/lib/analytics/constants";
import { yearRange, type DateRange } from "@/lib/analytics/calculations";
import { PROPERTY_BY_CODE, type PropertyCode } from "@/lib/constants";

export type AnalyticsProperty = "GROUP" | PropertyCode;

export interface AnalyticsFilter {
  property: AnalyticsProperty;
  /** A specific calendar year, or "all" for the full history. */
  year: number | "all";
}

const PROPERTY_CODES = Object.keys(PROPERTY_BY_CODE) as PropertyCode[];

/** The earliest year the arrival history can contain (VHP export start). */
export const ANALYTICS_MIN_YEAR = 2023;

/** Selectable years, newest first: MIN_YEAR … current calendar year. */
export function analyticsYearOptions(): number[] {
  const current = new Date().getUTCFullYear();
  const years: number[] = [];
  for (let y = current; y >= ANALYTICS_MIN_YEAR; y--) years.push(y);
  return years;
}

/** Parse the shared `?property=&year=` query into a typed filter. */
export function parseAnalyticsFilter(
  searchParams: Record<string, string | string[] | undefined> | undefined,
): AnalyticsFilter {
  const get = (k: string): string | undefined => {
    const v = searchParams?.[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const propRaw = (get("property") ?? "GROUP").toUpperCase();
  const property: AnalyticsProperty = (PROPERTY_CODES as string[]).includes(propRaw)
    ? (propRaw as PropertyCode)
    : "GROUP";

  const yearRaw = get("year");
  let year: number | "all";
  if (yearRaw === "all") {
    year = "all";
  } else {
    const n = Number(yearRaw);
    year = Number.isInteger(n) && n >= ANALYTICS_MIN_YEAR ? n : new Date().getUTCFullYear();
  }
  return { property, year };
}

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
  /** Range for the selected year, or the full data span when year = "all". */
  range: DateRange;
  /** Prior-year range (null when year = "all" or no prior data). */
  prevRange: DateRange | null;
  /** Years actually present in the loaded records, newest first. */
  presentYears: number[];
}

/** Resolve a filter into records + the active/comparison date ranges. */
export async function loadForFilter(filter: AnalyticsFilter): Promise<LoadedFilter> {
  const records = await loadArrivals(filter.property);
  const presentYears = [...new Set(records.map((r) => r.arrivalDate.getUTCFullYear()))].sort((a, b) => b - a);

  let range: DateRange;
  let prevRange: DateRange | null = null;
  if (filter.year === "all") {
    const minY = presentYears.length ? Math.min(...presentYears) : ANALYTICS_MIN_YEAR;
    const maxY = presentYears.length ? Math.max(...presentYears) : new Date().getUTCFullYear();
    range = { start: new Date(Date.UTC(minY, 0, 1)), end: new Date(Date.UTC(maxY + 1, 0, 1)) };
  } else {
    range = yearRange(filter.year);
    prevRange = yearRange(filter.year - 1);
  }
  return { filter, records, range, prevRange, presentYears };
}

/** Label for the active filter range, e.g. "2025" or "All years". */
export function filterRangeLabel(filter: AnalyticsFilter): string {
  return filter.year === "all" ? "All years" : String(filter.year);
}

/** Display label for a property filter. */
export function propertyLabel(property: AnalyticsProperty): string {
  return property === "GROUP" ? "All properties" : PROPERTY_BY_CODE[property].name;
}
