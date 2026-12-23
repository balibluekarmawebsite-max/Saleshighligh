/**
 * Pure filter model for the Marketing Analytics module — no DB access, so every
 * function here unit-tests with plain objects. `data.ts` re-exports these and
 * uses {@link resolveRange} inside `loadForFilter`.
 *
 * The URL query drives everything (`?property=&year=&month=&from=&to=&compare=`),
 * so every server-rendered page reads the same filter.
 *
 * Period precedence (most specific wins):
 *   1. custom date range  (from + to both present)
 *   2. year + month       (a single calendar month)
 *   3. year               (a whole calendar year)
 *   4. year = "all"       (the full arrival history; no comparison period)
 *
 * Comparison range (drives the ▲/▼ variance on every metric):
 *   - "ly"   → the same period one calendar year earlier.
 *   - "prev" → the period immediately before (previous month / previous year /
 *              the equal-length span just before a custom range).
 */

import {
  monthRange,
  precedingRange,
  shiftRangeByYears,
  yearRange,
  type DateRange,
} from "@/lib/analytics/calculations";
import { PROPERTY_BY_CODE, type PropertyCode } from "@/lib/constants";

export type AnalyticsProperty = "GROUP" | PropertyCode;

/** What the variance deltas compare the selected period against. */
export type AnalyticsCompare = "ly" | "prev";

export interface AnalyticsFilter {
  property: AnalyticsProperty;
  /** A specific calendar year, or "all" for the full history. */
  year: number | "all";
  /** 1–12 to narrow to a single month of `year`, or null for the whole year. */
  month: number | null;
  /** Custom range start, inclusive ISO `yyyy-mm-dd` — overrides year/month when paired with `to`. */
  from: string | null;
  /** Custom range end, inclusive ISO `yyyy-mm-dd`. */
  to: string | null;
  /** Comparison basis for variance deltas. */
  compare: AnalyticsCompare;
}

const PROPERTY_CODES = Object.keys(PROPERTY_BY_CODE) as PropertyCode[];
const DAY_MS = 86_400_000;

/** The earliest year the arrival history can contain (VHP export start). */
export const ANALYTICS_MIN_YEAR = 2023;

/** Full month names, index 0 = January. */
export const MONTH_LABELS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const;

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** Selectable years, newest first: MIN_YEAR … current calendar year. */
export function analyticsYearOptions(): number[] {
  const current = new Date().getUTCFullYear();
  const years: number[] = [];
  for (let y = current; y >= ANALYTICS_MIN_YEAR; y--) years.push(y);
  return years;
}

function firstParam(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

/** Validate + normalise an ISO `yyyy-mm-dd` string; returns null if malformed. */
export function normalizeIsoDate(raw: string | undefined): string | null {
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return null;
  const d = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return null;
  // Round-trip guard rejects impossible dates (e.g. 2026-13-40 → shifted).
  return d.toISOString().slice(0, 10) === raw ? raw : null;
}

/** ISO `yyyy-mm-dd` → Date at UTC midnight (assumes already validated). */
function isoToUtc(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

/** Parse the shared query into a typed, fully-defaulted filter. */
export function parseAnalyticsFilter(
  searchParams: Record<string, string | string[] | undefined> | undefined,
): AnalyticsFilter {
  const get = (k: string) => firstParam(searchParams?.[k]);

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

  const monthN = Number(get("month"));
  const month = Number.isInteger(monthN) && monthN >= 1 && monthN <= 12 ? monthN : null;

  const from = normalizeIsoDate(get("from"));
  const to = normalizeIsoDate(get("to"));

  const compare: AnalyticsCompare = get("compare") === "prev" ? "prev" : "ly";

  return { property, year, month, from, to, compare };
}

/** A resolved custom range, or null when from/to aren't a valid pair. */
export function customRange(filter: AnalyticsFilter): DateRange | null {
  if (!filter.from || !filter.to) return null;
  const start = isoToUtc(filter.from);
  const incl = isoToUtc(filter.to);
  if (incl.getTime() < start.getTime()) return null;
  // `to` is inclusive, so the exclusive end is the day after.
  return { start, end: new Date(incl.getTime() + DAY_MS) };
}

export interface ResolvedRange {
  /** Active range for the selected period. */
  range: DateRange;
  /** Comparison range (null when year = "all" — the whole history has no prior period). */
  prevRange: DateRange | null;
}

/**
 * Resolve a filter into the active range and its comparison range. `presentYears`
 * (the years actually in the data) is only used to bound the "all years" span.
 */
export function resolveRange(filter: AnalyticsFilter, presentYears: number[]): ResolvedRange {
  const custom = customRange(filter);
  if (custom) {
    return {
      range: custom,
      prevRange: filter.compare === "prev" ? precedingRange(custom) : shiftRangeByYears(custom, -1),
    };
  }

  if (filter.year === "all") {
    const minY = presentYears.length ? Math.min(...presentYears) : ANALYTICS_MIN_YEAR;
    const maxY = presentYears.length ? Math.max(...presentYears) : new Date().getUTCFullYear();
    return {
      range: { start: new Date(Date.UTC(minY, 0, 1)), end: new Date(Date.UTC(maxY + 1, 0, 1)) },
      prevRange: null,
    };
  }

  if (filter.month) {
    const range = monthRange(filter.year, filter.month);
    const prevRange =
      filter.compare === "prev"
        ? monthRange(filter.month === 1 ? filter.year - 1 : filter.year, filter.month === 1 ? 12 : filter.month - 1)
        : monthRange(filter.year - 1, filter.month);
    return { range, prevRange };
  }

  // Whole year: the previous period and last year are both the prior year.
  return { range: yearRange(filter.year), prevRange: yearRange(filter.year - 1) };
}

function formatIsoDay(iso: string): string {
  const d = isoToUtc(iso);
  return `${d.getUTCDate()} ${MONTH_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Label for the active filter range, e.g. "June 2026", "2025", "All years", or a custom span. */
export function filterRangeLabel(filter: AnalyticsFilter): string {
  if (filter.from && filter.to) return `${formatIsoDay(filter.from)} → ${formatIsoDay(filter.to)}`;
  if (filter.year === "all") return "All years";
  if (filter.month) return `${MONTH_LABELS[filter.month - 1]} ${filter.year}`;
  return String(filter.year);
}

/** Caption for the variance basis, e.g. "vs last year" / "vs previous period". */
export function compareCaption(filter: AnalyticsFilter): string {
  return filter.compare === "prev" ? "vs previous period" : "vs last year";
}

/** Display label for a property filter. */
export function propertyLabel(property: AnalyticsProperty): string {
  return property === "GROUP" ? "All properties" : PROPERTY_BY_CODE[property].name;
}
