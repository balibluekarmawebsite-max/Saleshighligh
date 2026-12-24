/**
 * Pure helpers for the PMS monthly-actuals recap (Marketing Analytics).
 *
 * The Overview + Compare headline KPIs (occupancy / ADR / RevPAR / revenue /
 * RN sold) are sourced from precise PMS monthly actuals (the `MonthlyActual`
 * table, backfilled per year via POST /api/analytics/actuals) rather than
 * computed from the raw arrival list — so they match the weekly report's
 * Section B. These functions take plain rows and aggregate them, so they
 * unit-test without a database.
 *
 * Aggregation is capacity-based and additive across months AND properties:
 *   occupancy = Σ sold-room-nights ÷ Σ available-room-nights
 *   ADR       = Σ revenue ÷ Σ sold-room-nights
 *   RevPAR    = Σ revenue ÷ Σ available-room-nights   (= occupancy × ADR)
 * For a single property-month this reproduces the stored PMS figures exactly
 * (e.g. 432 ÷ (18 rooms × 31 days) = 0.7742 → 77.42%), and a year/group total is
 * the correct volume-weighted blend. A stored per-month `revpar` is NOT summed
 * (it isn't additive); RevPAR is always derived from the totals.
 */

import { roomCountOf } from "@/lib/analytics/constants";
import { customRange } from "@/lib/analytics/filter";
import type { AnalyticsFilter } from "@/lib/analytics/filter";
import type { PropertyCode } from "@/lib/constants";

/** Calendar days in a month (month is 1–12). */
export function daysInMonth(year: number, month: number): number {
  // Day 0 of the next month is the last day of this month.
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Coerce a stored occupancy to a 0–1 fraction. The DB stores a fraction
 * (0.7742), but a pushed value may arrive as a percent (77.42); anything above
 * 1.5 is treated as a percent and divided by 100 (real occupancy, even with
 * overbooking, never reaches 150% as a fraction). Null/non-finite → null.
 */
export function normalizeOccupancy(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return value > 1.5 ? value / 100 : value;
}

/** One month of PMS actuals for one property (numbers; null = not supplied). */
export interface MonthlyActualRow {
  property: PropertyCode;
  year: number;
  month: number;
  rnSold: number | null;
  /** 0–1 fraction (already normalized), or null. */
  occupancy: number | null;
  adr: number | null;
  revpar: number | null;
  revenue: number | null;
}

/** Metrics shared by the PMS aggregate and the arrival-list `performance()`. */
export interface RecapMetrics {
  occupancy: number | null;
  adr: number | null;
  revpar: number | null;
  roomRevenue: number;
  roomNights: number;
  capacityRoomNights: number;
}

export interface ActualsAggregate extends RecapMetrics {
  /** True when at least one row carried usable revenue or occupancy data. */
  hasData: boolean;
}

const EMPTY: ActualsAggregate = {
  occupancy: null,
  adr: null,
  revpar: null,
  roomRevenue: 0,
  roomNights: 0,
  capacityRoomNights: 0,
  hasData: false,
};

/**
 * Blend a set of monthly actual rows into one performance figure. Capacity for
 * each row is `roomCount(property) × daysInMonth`, so occupancy/RevPAR are
 * correct across any mix of months and properties. Revenue and sold-nights fall
 * back through the stored fields (rnSold ↔ occupancy×capacity, revenue ↔
 * ADR×rnSold) so a partially-populated row still contributes.
 */
export function aggregateActuals(rows: MonthlyActualRow[]): ActualsAggregate {
  if (rows.length === 0) return { ...EMPTY };

  let totalRevenue = 0;
  let totalSold = 0;
  let totalCapacity = 0;
  let hasRevenue = false;
  let hasOcc = false;

  for (const row of rows) {
    const cap = roomCountOf(row.property) * daysInMonth(row.year, row.month);
    const occ = normalizeOccupancy(row.occupancy);

    // Revenue: stored → ADR×rnSold → ADR×occupancy×capacity.
    let rev = row.revenue;
    if (rev == null && row.adr != null && row.rnSold != null) rev = row.adr * row.rnSold;
    else if (rev == null && row.adr != null && occ != null) rev = row.adr * occ * cap;

    // Sold room-nights: stored → occupancy×capacity → revenue÷ADR.
    let sold = row.rnSold;
    if (sold == null && occ != null) sold = occ * cap;
    else if (sold == null && rev != null && row.adr != null && row.adr > 0) sold = rev / row.adr;

    if (rev != null && Number.isFinite(rev)) {
      totalRevenue += rev;
      hasRevenue = true;
    }
    // Only count capacity for months whose occupancy is knowable, so the
    // occupancy ratio never gets diluted by a revenue-only month.
    if (sold != null && Number.isFinite(sold)) {
      totalSold += sold;
      totalCapacity += cap;
      hasOcc = true;
    }
  }

  const hasData = hasRevenue || hasOcc;
  if (!hasData) return { ...EMPTY };

  return {
    occupancy: hasOcc && totalCapacity > 0 ? totalSold / totalCapacity : null,
    // ADR/RevPAR need revenue; without it they stay null (never a misleading 0).
    adr: hasRevenue && totalSold > 0 ? totalRevenue / totalSold : null,
    revpar: hasRevenue && totalCapacity > 0 ? totalRevenue / totalCapacity : null,
    roomRevenue: totalRevenue,
    roomNights: Math.round(totalSold),
    capacityRoomNights: totalCapacity,
    hasData,
  };
}

// ─── Period scope ────────────────────────────────────────────────────────────

/**
 * Which PMS period(s) the recap should read for a filter. PMS actuals are
 * monthly, so a custom day range can't be sliced from them ("custom" → fall
 * back to the arrival list). A full year or "all years" aggregates the relevant
 * months; a single month reads that month, with the comparison month determined
 * by the compare mode (prior-year same month, or the immediately preceding
 * month).
 */
export type RecapScope =
  | { kind: "custom" }
  | { kind: "all" }
  | { kind: "year"; year: number; compare: { year: number } }
  | { kind: "month"; year: number; month: number; compare: { year: number; month: number } };

export function recapScope(filter: AnalyticsFilter): RecapScope {
  if (customRange(filter)) return { kind: "custom" };
  if (filter.year === "all") return { kind: "all" };
  const year = filter.year;
  if (filter.month != null) {
    const m = filter.month;
    const compare =
      filter.compare === "prev"
        ? m === 1
          ? { year: year - 1, month: 12 }
          : { year, month: m - 1 }
        : { year: year - 1, month: m };
    return { kind: "month", year, month: m, compare };
  }
  return { kind: "year", year, compare: { year: year - 1 } };
}

/** Years that must be loaded to satisfy a scope (empty for custom). */
export function scopeYears(scope: RecapScope, presentYears: number[]): number[] {
  if (scope.kind === "custom") return [];
  if (scope.kind === "all") return [...presentYears];
  if (scope.kind === "year") return [...new Set([scope.year, scope.compare.year])];
  return [...new Set([scope.year, scope.compare.year])];
}

/** Rows for the scope's current period. */
export function selectCurrent(rows: MonthlyActualRow[], scope: RecapScope): MonthlyActualRow[] {
  if (scope.kind === "custom") return [];
  if (scope.kind === "all") return rows;
  if (scope.kind === "year") return rows.filter((r) => r.year === scope.year);
  return rows.filter((r) => r.year === scope.year && r.month === scope.month);
}

/** Rows for the scope's comparison period (empty when there is no comparison). */
export function selectComparison(rows: MonthlyActualRow[], scope: RecapScope): MonthlyActualRow[] {
  if (scope.kind === "year") return rows.filter((r) => r.year === scope.compare.year);
  if (scope.kind === "month")
    return rows.filter((r) => r.year === scope.compare.year && r.month === scope.compare.month);
  return [];
}
