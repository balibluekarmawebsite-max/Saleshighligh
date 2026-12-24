/**
 * Server-side data access for the PMS monthly-actuals recap.
 *
 * Reads precise monthly actuals for the Marketing Analytics headline KPIs from
 * the dedicated `MonthlyActual` table, falling back to the weekly report's
 * Section B (`WeeklyActual`) for any (property, year) not yet pulled into it —
 * so the current year keeps working immediately while historical years are
 * backfilled via POST /api/analytics/actuals. When neither source has data the
 * caller falls back to the arrival-list computation, so a figure is never blank.
 *
 * Only occupancy / ADR / RevPAR / revenue / RN-sold come from here; every
 * per-reservation breakdown (channel, nationality, LOS, booking window, room
 * type, day-of-week) stays computed from the `Arrival` list in `./calculations`.
 */

import { prisma } from "@/lib/prisma";
import {
  aggregateActuals,
  normalizeOccupancy,
  recapScope,
  scopeYears,
  selectComparison,
  selectCurrent,
  type ActualsAggregate,
  type MonthlyActualRow,
  type RecapMetrics,
} from "@/lib/analytics/actuals";
import type { AnalyticsFilter, AnalyticsProperty } from "@/lib/analytics/filter";
import { PROPERTY_BY_CODE, type PropertyCode } from "@/lib/constants";

const CODES = Object.keys(PROPERTY_BY_CODE) as PropertyCode[];

function dec(v: { toNumber(): number } | null): number | null {
  return v == null ? null : v.toNumber();
}

/** code → Property.id and id → code, loaded once per call. */
async function propertyIds(): Promise<{ idByCode: Map<PropertyCode, string>; codeById: Map<string, PropertyCode> }> {
  const props = await prisma.property.findMany({ select: { id: true, code: true } });
  const idByCode = new Map<PropertyCode, string>();
  const codeById = new Map<string, PropertyCode>();
  for (const p of props) {
    idByCode.set(p.code as PropertyCode, p.id);
    codeById.set(p.id, p.code as PropertyCode);
  }
  return { idByCode, codeById };
}

/**
 * Load monthly actual rows for a property (or all three for GROUP) across the
 * given years. For each (property, year) the dedicated `MonthlyActual` rows win;
 * where that pair has none, the weekly Section B `WeeklyActual` rows are used
 * instead. Occupancy from both tables is a 0–1 fraction.
 */
export async function loadActualRows(
  property: AnalyticsProperty,
  years: number[],
): Promise<MonthlyActualRow[]> {
  if (years.length === 0) return [];
  const { idByCode, codeById } = await propertyIds();
  const ids = property === "GROUP" ? [...idByCode.values()] : [idByCode.get(property)].filter((x): x is string => !!x);
  if (ids.length === 0) return [];

  const [monthly, weekly] = await Promise.all([
    prisma.monthlyActual.findMany({
      where: { propertyId: { in: ids }, year: { in: years } },
      select: { propertyId: true, year: true, month: true, rnSold: true, occupancy: true, adr: true, revpar: true, revenue: true },
    }),
    prisma.weeklyActual.findMany({
      where: { propertyId: { in: ids }, year: { in: years } },
      select: { propertyId: true, year: true, month: true, rnSold: true, occActual: true, arrActual: true, revActual: true },
    }),
  ]);

  // A (property, year) that has ANY dedicated monthly row ignores Section B for
  // that whole year — never blend the two sources within one year.
  const monthlyPairs = new Set(monthly.map((r) => `${r.propertyId}|${r.year}`));
  const out: MonthlyActualRow[] = [];

  for (const r of monthly) {
    const code = codeById.get(r.propertyId);
    if (!code) continue;
    out.push({
      property: code,
      year: r.year,
      month: r.month,
      rnSold: r.rnSold,
      occupancy: dec(r.occupancy),
      adr: dec(r.adr),
      revpar: dec(r.revpar),
      revenue: dec(r.revenue),
    });
  }
  for (const r of weekly) {
    if (monthlyPairs.has(`${r.propertyId}|${r.year}`)) continue;
    const code = codeById.get(r.propertyId);
    if (!code) continue;
    out.push({
      property: code,
      year: r.year,
      month: r.month,
      rnSold: r.rnSold,
      occupancy: dec(r.occActual),
      adr: dec(r.arrActual),
      revpar: null,
      revenue: dec(r.revActual),
    });
  }
  return out;
}

export interface RecapResult {
  /** "pms" when the current period has PMS actuals; "arrivals" to fall back. */
  basis: "pms" | "arrivals";
  /** Current-period PMS metrics (null when basis = "arrivals"). */
  current: RecapMetrics | null;
  /** Comparison-period PMS metrics (null when there is no comparable PMS data). */
  previous: RecapMetrics | null;
  /** Per-month PMS figures for the trend, keyed "year-month" (1-indexed). */
  monthly: Map<string, { occupancy: number | null; roomRevenue: number; hasData: boolean }>;
}

/**
 * Resolve the Overview recap for a filter. Returns PMS metrics for the selected
 * period and its comparison when available, plus a per-month map for the trend.
 * A custom day range (not sliceable from monthly PMS) returns basis "arrivals".
 */
export async function loadRecap(filter: AnalyticsFilter, presentYears: number[]): Promise<RecapResult> {
  const scope = recapScope(filter);
  if (scope.kind === "custom") {
    return { basis: "arrivals", current: null, previous: null, monthly: new Map() };
  }

  const rows = await loadActualRows(filter.property, scopeYears(scope, presentYears));
  const current = aggregateActuals(selectCurrent(rows, scope));
  const previous = aggregateActuals(selectComparison(rows, scope));

  // Per-month blend (sums properties within each month for GROUP) for the trend.
  const byMonth = new Map<string, MonthlyActualRow[]>();
  for (const r of rows) {
    const key = `${r.year}-${r.month}`;
    const bucket = byMonth.get(key);
    if (bucket) bucket.push(r);
    else byMonth.set(key, [r]);
  }
  const monthly = new Map<string, { occupancy: number | null; roomRevenue: number; hasData: boolean }>();
  for (const [key, group] of byMonth) {
    const agg = aggregateActuals(group);
    monthly.set(key, { occupancy: agg.occupancy, roomRevenue: agg.roomRevenue, hasData: agg.hasData });
  }

  return {
    basis: current.hasData ? "pms" : "arrivals",
    current: current.hasData ? current : null,
    previous: current.hasData && previous.hasData ? previous : null,
    monthly,
  };
}

export interface CompareActuals {
  /** True when the group has PMS data for the period (else fall back per property). */
  available: boolean;
  byCode: Partial<Record<PropertyCode, ActualsAggregate>>;
  group: ActualsAggregate | null;
}

/**
 * PMS actuals for the Compare matrix: per-property and group aggregates for the
 * selected period (current period only — the matrix shows no deltas). A custom
 * range returns `available: false` so the page uses arrival-list figures.
 */
export async function loadCompareActuals(filter: AnalyticsFilter, presentYears: number[]): Promise<CompareActuals> {
  const scope = recapScope({ ...filter, property: "GROUP" });
  if (scope.kind === "custom") return { available: false, byCode: {}, group: null };

  const rows = await loadActualRows("GROUP", scopeYears(scope, presentYears));
  const current = selectCurrent(rows, scope);
  const group = aggregateActuals(current);
  const byCode: Partial<Record<PropertyCode, ActualsAggregate>> = {};
  for (const code of CODES) byCode[code] = aggregateActuals(current.filter((r) => r.property === code));
  return { available: group.hasData, byCode, group };
}

/** One month of actuals to upsert (occupancy as a fraction OR a percent). */
export interface MonthlyActualInput {
  month: number;
  rnSold?: number | null;
  occupancy?: number | null;
  adr?: number | null;
  revpar?: number | null;
  revenue?: number | null;
}

/**
 * Upsert a property's monthly actuals for a year (merge: only the months
 * supplied are touched, so a partial pull never wipes other months). Occupancy
 * is normalized to a 0–1 fraction. Returns the number of months written.
 */
export async function upsertMonthlyActuals(
  code: PropertyCode,
  year: number,
  items: MonthlyActualInput[],
  source?: string | null,
): Promise<number> {
  const prop = await prisma.property.findUnique({ where: { code }, select: { id: true } });
  if (!prop) throw new Error(`unknown property "${code}".`);

  let written = 0;
  await prisma.$transaction(async (tx) => {
    for (const it of items) {
      if (!Number.isInteger(it.month) || it.month < 1 || it.month > 12) continue;
      const data = {
        rnSold: it.rnSold ?? null,
        occupancy: normalizeOccupancy(it.occupancy ?? null),
        adr: it.adr ?? null,
        revpar: it.revpar ?? null,
        revenue: it.revenue ?? null,
        source: source ?? null,
      };
      const hasAny =
        data.rnSold != null || data.occupancy != null || data.adr != null || data.revpar != null || data.revenue != null;
      if (!hasAny) continue;
      await tx.monthlyActual.upsert({
        where: { propertyId_year_month: { propertyId: prop.id, year, month: it.month } },
        update: data,
        create: { propertyId: prop.id, year, month: it.month, ...data },
      });
      written++;
    }
  });
  return written;
}

/** Verification summary for the GET endpoint: months present per (property, year). */
export async function monthlyActualsSummary(): Promise<{
  total: number;
  byPropertyYear: { property: PropertyCode; year: number; months: number }[];
}> {
  const { codeById } = await propertyIds();
  const rows = await prisma.monthlyActual.findMany({ select: { propertyId: true, year: true } });
  const agg = new Map<string, { property: PropertyCode; year: number; months: number }>();
  for (const r of rows) {
    const code = codeById.get(r.propertyId);
    if (!code) continue;
    const key = `${code}|${r.year}`;
    const cur = agg.get(key) ?? { property: code, year: r.year, months: 0 };
    cur.months += 1;
    agg.set(key, cur);
  }
  const byPropertyYear = [...agg.values()].sort((a, b) => b.year - a.year || a.property.localeCompare(b.property));
  return { total: rows.length, byPropertyYear };
}
