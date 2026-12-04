import { Prisma, type TripadvisorMetrics } from "@prisma/client";
import { unstable_noStore as noStore } from "next/cache";

import {
  achievementPct,
  avgCheck,
  cpc,
  ctr,
  momChange,
} from "@/lib/calculations";
import { prisma } from "@/lib/prisma";
import { BOOKING_WINDOW_BUCKETS } from "@/lib/sales/booking-window-logic";
import {
  MONTH_LABELS as SOJERN_MONTH_LABELS,
  SOJERN_METRICS,
} from "@/lib/sales/sojern-logic";
import { periodMonthShort } from "@/lib/labels";
import { getSegmentRuleMap } from "@/lib/sales/account-segment-rules";
import {
  accountKey,
  isExcluded,
  resolveSegment,
} from "@/lib/sales/account-segments";
import {
  channelLabel,
  channelSortKey,
} from "@/lib/sales/restaurant-acquisition-logic";
import { averageLosNights } from "@/lib/sales/guest-arrivals-logic";
import { getRoomTypeNameMap } from "@/lib/sales/room-type-name-rules";
import { resolveRoomTypeNames } from "@/lib/sales/room-type-names";

/**
 * Server-side data access for the dashboard. Reads RAW rows from Postgres and
 * shapes them into plain-number view models (Prisma `Decimal` → `number`) so
 * client chart components receive serializable data. Derived metrics are left
 * to lib/calculations at render time.
 */

export interface MetricAB {
  actual: number;
  budget: number;
}

export interface DepartmentRow {
  department: string;
  label: string;
  actual: number;
  budget: number;
}

export interface SegmentRow {
  segmentName: string;
  actualRoomNights: number;
  budgetRoomNights: number;
  actualRevenue: number;
  budgetRevenue: number;
}

export interface ExecutiveSummary {
  property: {
    code: string;
    name: string;
    area: string;
    roomCount: number;
    restaurantName: string;
    spaName: string;
  };
  period: Date | null;
  status: string | null;
  occupancy: MetricAB | null;
  adr: MetricAB | null;
  revpar: MetricAB | null;
  totalRevenue: MetricAB | null;
  departments: DepartmentRow[];
  segments: SegmentRow[];
}

const DEPARTMENT_LABELS: Record<string, string> = {
  ROOM_REVENUE: "Rooms",
  FNB: "Food & Beverage",
  SPA_WELLNESS: "Spa & Wellness",
  GALLERY: "Gallery",
  OOD: "Other Operating",
  TOTAL_REVENUE: "Total Revenue",
};

/** Revenue departments shown in the breakdown (Total is summarised separately). */
const REVENUE_DEPARTMENTS = [
  "ROOM_REVENUE",
  "FNB",
  "SPA_WELLNESS",
  "GALLERY",
  "OOD",
] as const;

export interface PropertyOption {
  code: string;
  name: string;
}

/** All properties, for the dashboard switcher. */
export async function getProperties(): Promise<PropertyOption[]> {
  noStore();
  const properties = await prisma.property.findMany({
    orderBy: { code: "asc" },
    select: { code: true, name: true },
  });
  return properties;
}

/** Resolve a requested property code to a valid one, falling back sensibly. */
export function resolveActiveCode(
  properties: PropertyOption[],
  requested: string | string[] | undefined,
): string {
  const code = typeof requested === "string" ? requested : undefined;
  return (
    properties.find((p) => p.code === code)?.code ??
    properties[0]?.code ??
    "BKDS"
  );
}

export const GROUP_CODE = "GROUP";

/** "2026-06" → Date at UTC midnight of the first of that month. */
export function periodToDate(period: string): Date {
  return new Date(`${period}-01T00:00:00.000Z`);
}

/** Date → "2026-06". */
export function dateToPeriod(date: Date): string {
  return date.toISOString().slice(0, 7);
}

export interface PeriodOption {
  period: string; // "yyyy-mm"
  status: string;
}

/** The report periods that exist for a property (newest first). */
export async function getPropertyPeriods(
  propertyCode: string,
): Promise<PeriodOption[]> {
  noStore();
  const property = await prisma.property.findUnique({
    where: { code: propertyCode },
    select: {
      periods: {
        orderBy: { period: "desc" },
        select: { period: true, status: true },
      },
    },
  });
  return (
    property?.periods.map((p) => ({
      period: dateToPeriod(p.period),
      status: p.status,
    })) ?? []
  );
}

export interface ShellData {
  properties: PropertyOption[];
  periodsByProperty: Record<string, PeriodOption[]>;
  defaultPath: string;
}

/** Everything the persistent shell (sidebar + context bar) needs, in one query. */
export async function getShellData(): Promise<ShellData> {
  noStore();
  const properties = await prisma.property.findMany({
    orderBy: { code: "asc" },
    select: {
      code: true,
      name: true,
      periods: {
        orderBy: { period: "desc" },
        select: { period: true, status: true },
      },
    },
  });

  const periodsByProperty: Record<string, PeriodOption[]> = {};
  for (const p of properties) {
    periodsByProperty[p.code] = p.periods.map((rp) => ({
      period: dateToPeriod(rp.period),
      status: rp.status,
    }));
  }

  // Default: first property that has data, at its latest period.
  let defaultPath = "/admin/import";
  const withData = properties.find((p) => p.periods.length > 0);
  if (withData) {
    defaultPath = `/dashboard/${withData.code}/${dateToPeriod(withData.periods[0]!.period)}/summary`;
  }

  return {
    properties: properties.map((p) => ({ code: p.code, name: p.name })),
    periodsByProperty,
    defaultPath,
  };
}

/**
 * Executive summary for a property's most recent report period. Returns `null`
 * if the property code is unknown.
 */
export async function getExecutiveSummary(
  propertyCode: string,
  period?: string,
): Promise<ExecutiveSummary | null> {
  noStore();
  const property = await prisma.property.findUnique({
    where: { code: propertyCode },
    include: {
      periods: {
        where: period ? { period: periodToDate(period) } : undefined,
        orderBy: { period: "desc" },
        take: 1,
        include: {
          revenueSummaries: true,
          segmentProduction: { where: { scope: "MTD" } },
        },
      },
    },
  });

  if (!property) return null;

  const base = {
    property: {
      code: property.code,
      name: property.name,
      area: property.area,
      roomCount: property.roomCount,
      restaurantName: property.restaurantName,
      spaName: property.spaName,
    },
  };

  const rp = property.periods[0];
  if (!rp) {
    return {
      ...base,
      period: null,
      status: null,
      occupancy: null,
      adr: null,
      revpar: null,
      totalRevenue: null,
      departments: [],
      segments: [],
    };
  }

  // Index revenue lines by department.
  const byDept = new Map<string, MetricAB>();
  for (const row of rp.revenueSummaries) {
    byDept.set(row.department, {
      actual: row.actual.toNumber(),
      budget: row.budget.toNumber(),
    });
  }

  const departments: DepartmentRow[] = REVENUE_DEPARTMENTS.filter((d) =>
    byDept.has(d),
  ).map((d) => ({
    department: d,
    label: DEPARTMENT_LABELS[d] ?? d,
    actual: byDept.get(d)!.actual,
    budget: byDept.get(d)!.budget,
  }));

  // Fold segment rows (ACTUAL/BUDGET) into one row per segment.
  const segMap = new Map<string, SegmentRow>();
  for (const row of rp.segmentProduction) {
    const existing =
      segMap.get(row.segmentName) ??
      ({
        segmentName: row.segmentName,
        actualRoomNights: 0,
        budgetRoomNights: 0,
        actualRevenue: 0,
        budgetRevenue: 0,
      } satisfies SegmentRow);
    if (row.series === "ACTUAL") {
      existing.actualRoomNights = row.roomNights;
      existing.actualRevenue = row.roomRevenue.toNumber();
    } else if (row.series === "BUDGET") {
      existing.budgetRoomNights = row.roomNights;
      existing.budgetRevenue = row.roomRevenue.toNumber();
    }
    segMap.set(row.segmentName, existing);
  }
  const segments = [...segMap.values()].sort(
    (a, b) =>
      Math.max(b.actualRevenue, b.budgetRevenue) -
      Math.max(a.actualRevenue, a.budgetRevenue),
  );

  return {
    ...base,
    period: rp.period,
    status: rp.status,
    occupancy: byDept.get("OCCUPANCY") ?? null,
    adr: byDept.get("ADR") ?? null,
    revpar: byDept.get("REVPAR") ?? null,
    totalRevenue: byDept.get("TOTAL_REVENUE") ?? null,
    departments,
    segments,
  };
}

// ─── Executive Summary page (aggregated) ─────────────────────────────────────

export interface MetricABL {
  actual: number;
  budget: number;
  lastYear: number | null;
}

export interface RevenueLine {
  department: string;
  label: string;
  actual: number;
  budget: number;
  lastYear: number | null;
  format: "idr" | "ratio";
}

export interface MixSlice {
  key: string;
  label: string;
  value: number;
}

export interface NarrativeBlock {
  content: string;
  aiGenerated: boolean;
}

export interface ForecastPoint {
  month: string; // "yyyy-mm"
  forecastOcc: number | null; // percent
  lastYearOcc: number | null;
  marketDemand: number | null;
}

export interface SummaryPageData {
  property: { code: string; name: string; area: string; roomCount: number };
  period: string;
  hasData: boolean;
  status: string | null;
  dataAsOf: string | null;
  metrics: {
    occupancy: MetricABL | null;
    adr: MetricABL | null;
    revpar: MetricABL | null;
    totalRevenue: MetricABL | null;
    roomRevenue: MetricABL | null;
  };
  revenueLines: RevenueLine[];
  mix: MixSlice[];
  narratives: {
    summary: NarrativeBlock | null;
    external: NarrativeBlock | null;
    internal: NarrativeBlock | null;
  };
  forecasts: ForecastPoint[];
}

const SUMMARY_LINES: {
  dept: string;
  label: string;
  format: "idr" | "ratio";
}[] = [
  { dept: "OCCUPANCY", label: "Occupancy", format: "ratio" },
  { dept: "ADR", label: "ADR", format: "idr" },
  { dept: "REVPAR", label: "RevPAR", format: "idr" },
  { dept: "ROOM_REVENUE", label: "Room Revenue", format: "idr" },
  { dept: "FNB", label: "F&B", format: "idr" },
  { dept: "SPA_WELLNESS", label: "Spa & Wellness", format: "idr" },
  { dept: "GALLERY", label: "Gallery", format: "idr" },
  { dept: "OOD", label: "OOD", format: "idr" },
  { dept: "TOTAL_REVENUE", label: "Total Revenue", format: "idr" },
];

const MIX_DEPARTMENTS: [string, string][] = [
  ["ROOM_REVENUE", "Rooms"],
  ["FNB", "F&B"],
  ["SPA_WELLNESS", "Spa & Wellness"],
  ["GALLERY", "Gallery"],
  ["OOD", "Other Operating"],
];

/** Single aggregated fetch backing the Executive Summary page. */
export async function getSummaryPageData(
  propertyCode: string,
  period: string,
): Promise<SummaryPageData | null> {
  noStore();
  const periodDate = periodToDate(period);
  const property = await prisma.property.findUnique({
    where: { code: propertyCode },
    include: {
      periods: {
        where: { period: periodDate },
        take: 1,
        include: {
          revenueSummaries: true,
          narrativeContent: {
            where: {
              section: {
                in: ["SUMMARY", "EXTERNAL_FACTORS", "INTERNAL_FACTORS"],
              },
            },
          },
          forecasts: { orderBy: { targetMonth: "asc" }, take: 6 },
        },
      },
    },
  });

  if (!property) return null;

  const base = {
    property: {
      code: property.code,
      name: property.name,
      area: property.area,
      roomCount: property.roomCount,
    },
    period,
  };

  const rp = property.periods[0];
  if (!rp) {
    return {
      ...base,
      hasData: false,
      status: null,
      dataAsOf: null,
      metrics: {
        occupancy: null,
        adr: null,
        revpar: null,
        totalRevenue: null,
        roomRevenue: null,
      },
      revenueLines: [],
      mix: [],
      narratives: { summary: null, external: null, internal: null },
      forecasts: [],
    };
  }

  const lastImport = await prisma.importHistory.findFirst({
    where: { propertyId: property.id, period: periodDate },
    orderBy: { createdAt: "desc" },
    select: { createdAt: true },
  });
  const dataAsOf = (lastImport?.createdAt ?? rp.updatedAt).toISOString();

  const byDept = new Map<string, MetricABL>();
  for (const row of rp.revenueSummaries) {
    byDept.set(row.department, {
      actual: row.actual.toNumber(),
      budget: row.budget.toNumber(),
      lastYear: row.lastYear ? row.lastYear.toNumber() : null,
    });
  }

  const revenueLines: RevenueLine[] = SUMMARY_LINES.filter((l) =>
    byDept.has(l.dept),
  ).map((l) => {
    const m = byDept.get(l.dept)!;
    return {
      department: l.dept,
      label: l.label,
      actual: m.actual,
      budget: m.budget,
      lastYear: m.lastYear,
      format: l.format,
    };
  });

  const mix: MixSlice[] = MIX_DEPARTMENTS.map(([dept, label]) => ({
    key: dept,
    label,
    value: byDept.get(dept)?.actual ?? 0,
  })).filter((s) => s.value > 0);

  const narrative = (section: string): NarrativeBlock | null => {
    const n = rp.narrativeContent.find((x) => x.section === section);
    return n ? { content: n.content, aiGenerated: n.aiGenerated } : null;
  };

  const forecasts: ForecastPoint[] = rp.forecasts.map((f) => ({
    month: dateToPeriod(f.targetMonth),
    forecastOcc: f.forecastOccPct ? f.forecastOccPct.toNumber() * 100 : null,
    lastYearOcc: f.lastYearOccPct ? f.lastYearOccPct.toNumber() * 100 : null,
    marketDemand: f.marketDemandPct ? f.marketDemandPct.toNumber() * 100 : null,
  }));

  return {
    ...base,
    hasData: true,
    status: rp.status,
    dataAsOf,
    metrics: {
      occupancy: byDept.get("OCCUPANCY") ?? null,
      adr: byDept.get("ADR") ?? null,
      revpar: byDept.get("REVPAR") ?? null,
      totalRevenue: byDept.get("TOTAL_REVENUE") ?? null,
      roomRevenue: byDept.get("ROOM_REVENUE") ?? null,
    },
    revenueLines,
    mix,
    narratives: {
      summary: narrative("SUMMARY"),
      external: narrative("EXTERNAL_FACTORS"),
      internal: narrative("INTERNAL_FACTORS"),
    },
    forecasts,
  };
}

// ─── Rooms — Segments & Accounts page (aggregated) ───────────────────────────

export interface SeriesTriple {
  rn: number;
  arr: number;
  revenue: number;
}

export interface SegmentRowFull {
  name: string;
  actual: SeriesTriple;
  budget: SeriesTriple;
  lastYear: SeriesTriple | null;
}

export interface AccountRowFull {
  rank: number;
  accountName: string;
  accountType: string;
  roomNights: number;
  revenue: number;
  pctOfRevenue: number;
}

export interface SegmentsPageData {
  property: { code: string; name: string; area: string; roomCount: number };
  period: string;
  scope: "MTD" | "YTD";
  hasData: boolean;
  status: string | null;
  segments: SegmentRowFull[];
  totals: {
    actual: SeriesTriple;
    budget: SeriesTriple;
    lastYear: SeriesTriple | null;
  };
  accounts: AccountRowFull[];
  accountsTotalRevenue: number;
}

const ZERO_TRIPLE: SeriesTriple = { rn: 0, arr: 0, revenue: 0 };

function blendedArr(revenue: number, rn: number): number {
  return rn > 0 ? revenue / rn : 0;
}

/** Aggregated data for the Rooms → Market Segment & Account Production page. */
export async function getSegmentsPageData(
  propertyCode: string,
  period: string,
  scope: "MTD" | "YTD" = "MTD",
): Promise<SegmentsPageData | null> {
  noStore();
  const property = await prisma.property.findUnique({
    where: { code: propertyCode },
    include: {
      periods: {
        where: { period: periodToDate(period) },
        take: 1,
        include: {
          segmentProduction: { where: { scope } },
          accountProduction: { orderBy: { revenue: "desc" } },
        },
      },
    },
  });

  if (!property) return null;

  const base = {
    property: {
      code: property.code,
      name: property.name,
      area: property.area,
      roomCount: property.roomCount,
    },
    period,
    scope,
  };

  const rp = property.periods[0];
  if (!rp) {
    return {
      ...base,
      hasData: false,
      status: null,
      segments: [],
      totals: { actual: ZERO_TRIPLE, budget: ZERO_TRIPLE, lastYear: null },
      accounts: [],
      accountsTotalRevenue: 0,
    };
  }

  const segMap = new Map<string, SegmentRowFull>();
  for (const row of rp.segmentProduction) {
    const entry =
      segMap.get(row.segmentName) ??
      ({
        name: row.segmentName,
        actual: { ...ZERO_TRIPLE },
        budget: { ...ZERO_TRIPLE },
        lastYear: null,
      } satisfies SegmentRowFull);
    const triple: SeriesTriple = {
      rn: row.roomNights,
      arr: row.arr.toNumber(),
      revenue: row.roomRevenue.toNumber(),
    };
    if (row.series === "ACTUAL") entry.actual = triple;
    else if (row.series === "BUDGET") entry.budget = triple;
    else if (row.series === "LAST_YEAR") entry.lastYear = triple;
    segMap.set(row.segmentName, entry);
  }
  const segments = [...segMap.values()].sort(
    (a, b) =>
      b.actual.revenue - a.actual.revenue ||
      b.budget.revenue - a.budget.revenue,
  );

  const sumTriple = (
    pick: (s: SegmentRowFull) => SeriesTriple | null,
  ): SeriesTriple => {
    const rn = segments.reduce((t, s) => t + (pick(s)?.rn ?? 0), 0);
    const revenue = segments.reduce((t, s) => t + (pick(s)?.revenue ?? 0), 0);
    return { rn, revenue, arr: blendedArr(revenue, rn) };
  };
  const hasLastYear = segments.some((s) => s.lastYear !== null);
  const totals = {
    actual: sumTriple((s) => s.actual),
    budget: sumTriple((s) => s.budget),
    lastYear: hasLastYear ? sumTriple((s) => s.lastYear) : null,
  };

  // Resolve each account's segment from the saved rules (by name) at READ time —
  // so rule edits re-segment every property/period without re-import — and drop
  // EXCLUDE accounts (totals, vouchers). Rank + % are computed on the kept set.
  const ruleMap = await getSegmentRuleMap();
  const keptAccounts = rp.accountProduction
    .map((a) => ({
      a,
      segment: resolveSegment(a.accountName, {
        rule: ruleMap.get(accountKey(a.accountName)),
        hint: a.accountType,
      }),
    }))
    .filter((x) => !isExcluded(x.segment));
  const accountsTotalRevenue = keptAccounts.reduce(
    (t, x) => t + x.a.revenue.toNumber(),
    0,
  );
  const accounts: AccountRowFull[] = keptAccounts.map((x, i) => {
    const revenue = x.a.revenue.toNumber();
    return {
      rank: i + 1,
      accountName: x.a.accountName,
      accountType: x.segment,
      roomNights: x.a.roomNights,
      revenue,
      pctOfRevenue:
        accountsTotalRevenue > 0 ? (revenue / accountsTotalRevenue) * 100 : 0,
    };
  });

  return {
    ...base,
    hasData: true,
    status: rp.status,
    segments,
    totals,
    accounts,
    accountsTotalRevenue,
  };
}

// ─── Rooms — Room Types page (aggregated) ────────────────────────────────────

export interface RoomTypePageData {
  property: { code: string; name: string; area: string; roomCount: number };
  period: string;
  hasData: boolean;
  status: string | null;
  roomTypes: RoomTypeRow[];
  narrative: NarrativeBlock | null;
}

/** Aggregated data for the Rooms → Room Types page. */
export async function getRoomTypesPageData(
  propertyCode: string,
  period: string,
): Promise<RoomTypePageData | null> {
  noStore();
  const property = await prisma.property.findUnique({
    where: { code: propertyCode },
    include: {
      periods: {
        where: { period: periodToDate(period) },
        take: 1,
        include: {
          roomTypeProduction: true,
          narrativeContent: { where: { section: "ROOMTYPE_ANALYSIS" } },
        },
      },
    },
  });

  if (!property) return null;

  const base = {
    property: {
      code: property.code,
      name: property.name,
      area: property.area,
      roomCount: property.roomCount,
    },
    period,
  };

  const rp = property.periods[0];
  if (!rp) {
    return {
      ...base,
      hasData: false,
      status: null,
      roomTypes: [],
      narrative: null,
    };
  }

  const roomTypes = toRoomTypeRows(
    rp.roomTypeProduction,
    await getRoomTypeNameMap(property.code),
  );

  const narr = rp.narrativeContent[0];

  return {
    ...base,
    hasData: true,
    status: rp.status,
    roomTypes,
    narrative: narr
      ? { content: narr.content, aiGenerated: narr.aiGenerated }
      : null,
  };
}

// ─── Rooms — Guests (nationality, geography, LOS) page ───────────────────────

export interface NationalityRank {
  rank: number;
  countryName: string;
  countryCode: string | null;
  roomNights: number;
  sharePct: number;
  lastYearRoomNights: number | null;
  rankMovement: number | null; // + = moved up vs last year
}

export interface LosBucketRow {
  bucket: string;
  bookings: number;
  roomNights: number;
  lastYearRoomNights: number | null;
  sharePct: number;
}

export interface GuestsPageData {
  property: { code: string; name: string; area: string; roomCount: number };
  period: string;
  scope: "MTD" | "YTD";
  hasData: boolean;
  nationalities: NationalityRank[];
  losBuckets: LosBucketRow[];
  avgLos: number | null;
  share3Plus: number | null;
  dominantBucket: string | null;
}

/** Aggregated data for the Rooms → Guests (nationality / geography / LOS) page. */
export async function getGuestsPageData(
  propertyCode: string,
  period: string,
  scope: "MTD" | "YTD" = "MTD",
): Promise<GuestsPageData | null> {
  noStore();
  const property = await prisma.property.findUnique({
    where: { code: propertyCode },
    include: {
      periods: {
        where: { period: periodToDate(period) },
        take: 1,
        include: {
          nationality: { where: { scope }, orderBy: { roomNights: "desc" } },
          lengthOfStay: true,
        },
      },
    },
  });

  if (!property) return null;

  const base = {
    property: {
      code: property.code,
      name: property.name,
      area: property.area,
      roomCount: property.roomCount,
    },
    period,
    scope,
  };

  const rp = property.periods[0];
  if (!rp) {
    return {
      ...base,
      hasData: false,
      nationalities: [],
      losBuckets: [],
      avgLos: null,
      share3Plus: null,
      dominantBucket: null,
    };
  }

  const totalRN = rp.nationality.reduce((s, n) => s + n.roomNights, 0);

  // Last-year ranking (only among rows that carry a last-year value).
  const lyRank = new Map<string, number>();
  rp.nationality
    .filter((n) => n.roomNightsLastYear !== null)
    .sort((a, b) => (b.roomNightsLastYear ?? 0) - (a.roomNightsLastYear ?? 0))
    .forEach((n, i) => lyRank.set(n.countryName, i + 1));

  const nationalities: NationalityRank[] = rp.nationality.map((n, i) => {
    const rank = i + 1;
    const prev = lyRank.get(n.countryName);
    return {
      rank,
      countryName: n.countryName,
      countryCode: n.countryCode,
      roomNights: n.roomNights,
      sharePct: totalRN > 0 ? (n.roomNights / totalRN) * 100 : 0,
      lastYearRoomNights: n.roomNightsLastYear ?? null,
      rankMovement: prev !== undefined ? prev - rank : null,
    };
  });

  const LOS_ORDER_LOCAL = ["1", "2", "3", "4", "5", "6", "7+"];
  const losSorted = [...rp.lengthOfStay].sort(
    (a, b) =>
      LOS_ORDER_LOCAL.indexOf(a.losBucket) -
      LOS_ORDER_LOCAL.indexOf(b.losBucket),
  );
  const totalLosRN = losSorted.reduce((s, l) => s + l.roomNights, 0);
  const losBuckets: LosBucketRow[] = losSorted.map((l) => ({
    bucket: l.losBucket,
    bookings: l.bookings,
    roomNights: l.roomNights,
    lastYearRoomNights: l.lastYearRoomNights ?? null,
    sharePct: totalLosRN > 0 ? (l.roomNights / totalLosRN) * 100 : 0,
  }));
  const threePlus = losSorted
    .filter((l) => ["3", "4", "5", "6", "7+"].includes(l.losBucket))
    .reduce((s, l) => s + l.roomNights, 0);
  const dominant = [...losSorted].sort(
    (a, b) => b.roomNights - a.roomNights,
  )[0];

  return {
    ...base,
    hasData: true,
    nationalities,
    losBuckets,
    avgLos: averageLosNights(losSorted),
    share3Plus: totalLosRN > 0 ? (threePlus / totalLosRN) * 100 : null,
    dominantBucket: dominant ? dominant.losBucket : null,
  };
}

// ─── Marketing (Digital Ads & Online Reputation) page ───────────────────────

export interface AdsPlatformRow {
  platform: string;
  spend: number;
  impressions: number;
  clicks: number;
  reach: number | null;
  conversions: number | null;
  trackedRevenue: number;
  ctr: number | null;
  cpc: number | null;
}

export interface AdsSummary {
  totalSpend: number;
  trackedRevenue: number;
  roasPct: number | null;
  roasRatio: number | null;
  totalClicks: number;
  /** Total ad-reported conversions (null when no platform reported any). */
  totalConversions: number | null;
  platforms: AdsPlatformRow[];
}

export interface RoasPoint {
  month: string;
  roasPct: number | null;
}

export interface RankCard {
  platform: string;
  rank: number | null;
  totalInMarket: number | null;
  rating: number | null;
  change: number | null; // prevRank - rank (+ = improved, lower is better)
}

export interface RankTrendPoint {
  month: string;
  BOOKING: number | null;
  EXPEDIA: number | null;
  TRIPADVISOR: number | null;
}

export interface RankHistoryCell {
  rank: number;
  totalInMarket: number | null;
  rating: number | null;
}

export interface RankHistoryRow {
  period: string;
  month: string;
  BOOKING: RankHistoryCell | null;
  EXPEDIA: RankHistoryCell | null;
  TRIPADVISOR: RankHistoryCell | null;
}

export interface TripMetric {
  key: string;
  label: string;
  value: number;
  mom: number | null;
  /** Raw stored reported MoM (for seeding the editor); absent when computed. */
  reportedMom?: number | null;
}

export interface MarketingPageData {
  property: { code: string; name: string; area: string; roomCount: number };
  period: string;
  hasData: boolean;
  ads: AdsSummary | null;
  roasTrend: RoasPoint[];
  spendRevenue: { platform: string; spend: number; revenue: number }[];
  rankCards: RankCard[];
  rankTrend: RankTrendPoint[];
  rankHistory: RankHistoryRow[];
  tripadvisor: {
    rank: number | null;
    totalInMarket: number | null;
    rating: number | null;
    area: string;
    metrics: TripMetric[];
  } | null;
}

const ADS_PLATFORM_ORDER = ["GOOGLE", "META", "OPENAI", "CORPORATE"];
const RANK_PLATFORMS = ["BOOKING", "EXPEDIA", "TRIPADVISOR"] as const;

type RawAd = {
  platform: string;
  spend: { toNumber(): number };
  impressions: number;
  clicks: number;
  reach: number | null;
  conversions: number | null;
  trackedRevenue: { toNumber(): number };
  bookedRevenue: { toNumber(): number } | null;
};

/** Headline revenue for an ads period: the blended BOOKED revenue when present
 * (the ads dashboard's basis), else the sum of per-platform conversion value
 * (legacy imports). Booked revenue is stored identically on each row, so take
 * the max rather than the sum. */
function headlineAdsRevenue(rows: RawAd[]): number {
  const booked = Math.max(
    0,
    ...rows.map((a) => a.bookedRevenue?.toNumber() ?? 0),
  );
  return booked > 0
    ? booked
    : rows.reduce((s, a) => s + a.trackedRevenue.toNumber(), 0);
}

/** Build the ads summary + spend/revenue + ROAS trend for one business unit. */
function buildAdsBlock(
  currentAds: RawAd[],
  ascPeriods: { period: Date; adsPerformance: RawAd[] }[],
): {
  ads: AdsSummary | null;
  spendRevenue: { platform: string; spend: number; revenue: number }[];
  roasTrend: RoasPoint[];
} {
  const sorted = [...currentAds].sort(
    (a, b) =>
      ADS_PLATFORM_ORDER.indexOf(a.platform) -
      ADS_PLATFORM_ORDER.indexOf(b.platform),
  );
  let ads: AdsSummary | null = null;
  let spendRevenue: { platform: string; spend: number; revenue: number }[] = [];
  if (sorted.length > 0) {
    const totalSpend = sorted.reduce((s, a) => s + a.spend.toNumber(), 0);
    const trackedRevenue = headlineAdsRevenue(sorted); // booked revenue when available
    const totalClicks = sorted.reduce((s, a) => s + a.clicks, 0);
    const roasRatio = totalSpend > 0 ? trackedRevenue / totalSpend : null;
    const anyConversions = sorted.some((a) => a.conversions !== null);
    const totalConversions = anyConversions
      ? sorted.reduce((s, a) => s + (a.conversions ?? 0), 0)
      : null;
    ads = {
      totalSpend,
      trackedRevenue,
      roasRatio,
      roasPct: roasRatio !== null ? roasRatio * 100 : null,
      totalClicks,
      totalConversions,
      platforms: sorted.map((a) => ({
        platform: a.platform,
        spend: a.spend.toNumber(),
        impressions: a.impressions,
        clicks: a.clicks,
        reach: a.reach,
        conversions: a.conversions,
        trackedRevenue: a.trackedRevenue.toNumber(),
        ctr: ctr(a.clicks, a.impressions),
        cpc: cpc(a.spend.toNumber(), a.clicks),
      })),
    };
    spendRevenue = sorted.map((a) => ({
      platform: a.platform,
      spend: a.spend.toNumber(),
      revenue: a.trackedRevenue.toNumber(),
    }));
  }
  const roasTrend: RoasPoint[] = ascPeriods.slice(-6).map((p) => {
    const spend = p.adsPerformance.reduce((s, a) => s + a.spend.toNumber(), 0);
    const rev = headlineAdsRevenue(p.adsPerformance);
    return {
      month: periodMonthShort(dateToPeriod(p.period)),
      roasPct: spend > 0 ? (rev / spend) * 100 : null,
    };
  });
  return { ads, spendRevenue, roasTrend };
}

/** Aggregated data for the Marketing (ads + reputation) page. */
export async function getMarketingPageData(
  propertyCode: string,
  period: string,
): Promise<MarketingPageData | null> {
  noStore();
  const selectedDate = periodToDate(period);
  const property = await prisma.property.findUnique({
    where: { code: propertyCode },
    include: {
      periods: {
        where: { period: { lte: selectedDate } },
        orderBy: { period: "desc" },
        take: 12,
        include: {
          adsPerformance: { where: { unit: "HOTEL" } },
          platformRankings: true,
          tripadvisorMetrics: { where: { unit: "HOTEL" } },
        },
      },
    },
  });

  if (!property) return null;

  const base = {
    property: {
      code: property.code,
      name: property.name,
      area: property.area,
      roomCount: property.roomCount,
    },
    period,
  };

  const current = property.periods.find(
    (p) => p.period.getTime() === selectedDate.getTime(),
  );
  if (!current) {
    return {
      ...base,
      hasData: false,
      ads: null,
      roasTrend: [],
      spendRevenue: [],
      rankCards: [],
      rankTrend: [],
      rankHistory: [],
      tripadvisor: null,
    };
  }
  const previous = property.periods.find(
    (p) => p.period.getTime() < selectedDate.getTime(),
  );

  // Ads (oldest → newest for trends)
  const asc = [...property.periods].reverse();
  const { ads, spendRevenue, roasTrend } = buildAdsBlock(
    current.adsPerformance,
    asc,
  );

  const rankTrend: RankTrendPoint[] = asc.slice(-12).map((p) => {
    const find = (pl: string) =>
      p.platformRankings.find((r) => r.platform === pl)?.rank ?? null;
    return {
      month: periodMonthShort(dateToPeriod(p.period)),
      BOOKING: find("BOOKING"),
      EXPEDIA: find("EXPEDIA"),
      TRIPADVISOR: find("TRIPADVISOR"),
    };
  });

  // Rank cards
  const rankCards: RankCard[] = RANK_PLATFORMS.map((pl) => {
    const cur = current.platformRankings.find((r) => r.platform === pl);
    const prev = previous?.platformRankings.find((r) => r.platform === pl);
    return {
      platform: pl,
      rank: cur?.rank ?? null,
      totalInMarket: cur?.totalInMarket ?? null,
      rating: cur?.rating != null ? cur.rating.toNumber() : null,
      change: cur && prev ? prev.rank - cur.rank : null,
    };
  });

  // Full rank history ("every month recorded") — all periods with any ranking,
  // newest first, for the show-more track record.
  const historyPeriods = await prisma.reportPeriod.findMany({
    where: { propertyId: property.id, platformRankings: { some: {} } },
    orderBy: { period: "desc" },
    select: {
      period: true,
      platformRankings: {
        select: {
          platform: true,
          rank: true,
          totalInMarket: true,
          rating: true,
        },
      },
    },
  });
  const rankHistory: RankHistoryRow[] = historyPeriods.map((p) => {
    const cell = (pl: string): RankHistoryCell | null => {
      const r = p.platformRankings.find((x) => x.platform === pl);
      return r
        ? {
            rank: r.rank,
            totalInMarket: r.totalInMarket,
            rating: r.rating ? r.rating.toNumber() : null,
          }
        : null;
    };
    return {
      period: dateToPeriod(p.period),
      month: periodMonthShort(dateToPeriod(p.period)),
      BOOKING: cell("BOOKING"),
      EXPEDIA: cell("EXPEDIA"),
      TRIPADVISOR: cell("TRIPADVISOR"),
    };
  });

  // Tripadvisor
  const tm = current.tripadvisorMetrics[0];
  const prevTm = previous?.tripadvisorMetrics[0];
  let tripadvisor: MarketingPageData["tripadvisor"] = null;
  if (tm) {
    const taRank = current.platformRankings.find(
      (r) => r.platform === "TRIPADVISOR",
    );
    const mom = (cur: number, prev: number | undefined) =>
      prev === undefined ? null : momChange(cur, prev);
    tripadvisor = {
      rank: taRank?.rank ?? null,
      totalInMarket: taRank?.totalInMarket ?? null,
      rating: tm.avgRating.toNumber(),
      area: property.area,
      metrics: [
        {
          key: "impressions",
          label: "Listing Impressions",
          value: tm.impressions,
          mom: mom(tm.impressions, prevTm?.impressions),
        },
        {
          key: "pageVisitors",
          label: "Page Visitors",
          value: tm.pageVisitors,
          mom: mom(tm.pageVisitors, prevTm?.pageVisitors),
        },
        {
          key: "newReviews",
          label: "New Reviews",
          value: tm.newReviews,
          mom: mom(tm.newReviews, prevTm?.newReviews),
        },
        {
          key: "websiteClicks",
          label: "Website Clicks",
          value: tm.websiteClicks,
          mom: mom(tm.websiteClicks, prevTm?.websiteClicks),
        },
        {
          key: "mapViews",
          label: "Map Views",
          value: tm.mapViews,
          mom: mom(tm.mapViews, prevTm?.mapViews),
        },
        {
          key: "phoneCalls",
          label: "Phone Calls",
          value: tm.phoneCalls,
          mom: mom(tm.phoneCalls, prevTm?.phoneCalls),
        },
      ],
    };
  }

  return {
    ...base,
    hasData: true,
    ads,
    roasTrend,
    spendRevenue,
    rankCards,
    rankTrend,
    rankHistory,
    tripadvisor,
  };
}

// ─── Restaurant page (aggregated) ────────────────────────────────────────────

export interface MealRow {
  meal: string; // BREAKFAST | LUNCH | DINNER
  coversActual: number;
  coversBudget: number;
  revenueActual: number;
  revenueBudget: number;
  avgCheckActual: number | null;
  avgCheckBudget: number | null;
  pctOfRevenue: number; // share of restaurant actual revenue
}

export type FnbSourceCategory = "IN_HOUSE" | "OUTSIDER" | "PLATFORM";

export interface SourceRow {
  sourceName: string;
  category: FnbSourceCategory;
  persons: number;
  revenue: number;
  avgCheck: number | null;
  pctPersons: number;
}

export interface AcqRow {
  channel: string; // free text: Walk-in | Repeater | Chope | Phone/WA | …
  label: string; // display label (channelLabel)
  bookingsPct: number; // display percent (0–100)
  coversPct: number;
}

export interface AcqDailyPoint {
  day: number; // 1–31
  bookings: number;
  covers: number;
}

export interface ChopeSummary {
  fulfilledBookings: number;
  fulfilledCovers: number;
  cancelledBookings: number;
  cancelledCovers: number;
  noShows: number;
  noShowCovers: number;
  upcomingBookings: number;
  upcomingCovers: number;
  walkinBookings: number;
  walkinCovers: number;
  revenue: number;
  platformBookings: number;
  platformCovers: number;
  directBookings: number;
  directCovers: number;
  averagePartySize: number | null;
  /** The given % of restaurant revenue, else derived from revenue / restaurant revenue. */
  pctOfRestaurantRevenue: number | null;
  /** The raw stored % (null when not entered) — for seeding the editor. */
  revenuePctGiven: number | null;
}

export interface ChopeDailyPoint {
  day: number; // 1–31
  platformBookings: number;
  directBookings: number;
}

export interface GokaiMetric {
  key: string;
  label: string;
  value: number;
  format: "number" | "pct" | "idr";
  /** Display MoM: the reported value, else computed from the previous period. */
  mom: number | null;
  /** The raw stored reported MoM (null/absent when not entered) — for seeding the editor. */
  reportedMom?: number | null;
}

export interface GokaiSummary {
  unit: string; // RESTAURANT or HOTEL (fallback)
  metrics: GokaiMetric[];
}

export interface TripadvisorSummary {
  rank: number | null;
  totalInMarket: number | null;
  rating: number | null;
  area: string;
  noun: string; // "restaurants" | "Spas & Wellness" | …
  metrics: TripMetric[];
}

/**
 * Build a TripadvisorSummary from a TripadvisorMetrics row (or null when the
 * period has none). Each metric prefers the report's own "vs previous period" %;
 * the block renders the same whatever the unit. `includeMenuViews` is false for
 * the spa (a spa listing has no menu). Shared by the restaurant and spa reads so
 * both stay identical.
 */
function buildTripadvisorSummary(
  tm: TripadvisorMetrics | undefined,
  area: string,
  noun: string,
  opts?: { includeMenuViews?: boolean },
): TripadvisorSummary | null {
  if (!tm) return null;
  const rep = (d: Prisma.Decimal | null) => (d == null ? null : d.toNumber());
  const metric = (
    key: string,
    label: string,
    value: number,
    reported: number | null,
  ): TripMetric => ({
    key,
    label,
    value,
    mom: reported,
    reportedMom: reported,
  });
  const metrics: TripMetric[] = [
    metric(
      "impressions",
      "Listing Impressions",
      tm.impressions,
      rep(tm.impressionsMom),
    ),
    metric(
      "pageVisitors",
      "Unique Page Visitors",
      tm.pageVisitors,
      rep(tm.pageVisitorsMom),
    ),
    metric("newReviews", "New Reviews", tm.newReviews, rep(tm.newReviewsMom)),
    metric("qrReviews", "QR Code Reviews", tm.qrReviews ?? 0, null),
    metric(
      "photoViews",
      "Photo Views",
      tm.photoViews ?? 0,
      rep(tm.photoViewsMom),
    ),
    metric(
      "videoViews",
      "Video Views",
      tm.videoViews ?? 0,
      rep(tm.videoViewsMom),
    ),
    metric(
      "specialOfferClicks",
      "Special Offer Clicks",
      tm.specialOfferClicks ?? 0,
      rep(tm.specialOfferClicksMom),
    ),
    metric(
      "updateViews",
      "Update Views",
      tm.updateViews ?? 0,
      rep(tm.updateViewsMom),
    ),
    ...(opts?.includeMenuViews === false
      ? []
      : [
          metric(
            "menuViews",
            "Menu Views",
            tm.menuViews ?? 0,
            rep(tm.menuViewsMom),
          ),
        ]),
    metric("phoneCalls", "Phone Calls", tm.phoneCalls, rep(tm.phoneCallsMom)),
    metric(
      "websiteClicks",
      "Website Clicks",
      tm.websiteClicks,
      rep(tm.websiteClicksMom),
    ),
    metric("mapViews", "Map Views", tm.mapViews, rep(tm.mapViewsMom)),
  ];
  return {
    rank: tm.rank,
    totalInMarket: tm.totalInMarket,
    rating: tm.avgRating.toNumber(),
    area,
    noun,
    metrics,
  };
}

export interface RestaurantPageData {
  property: {
    code: string;
    name: string;
    area: string;
    restaurantName: string;
  };
  period: string;
  hasData: boolean;
  status: string | null;
  overview: {
    covers: MetricAB;
    revenue: MetricAB;
    avgCheckActual: number | null;
    avgCheckBudget: number | null;
    revenueAchievementPct: number | null;
  } | null;
  meals: MealRow[];
  restaurantRevenueActual: number;
  restaurantRevenueBudget: number;
  sources: SourceRow[];
  acquisition: AcqRow[];
  acquisitionDaily: AcqDailyPoint[];
  acquisitionNarrative: NarrativeBlock | null;
  chope: ChopeSummary | null;
  chopeDaily: ChopeDailyPoint[];
  chopeNarrative: NarrativeBlock | null;
  gokai: GokaiSummary | null;
  gokaiNarrative: NarrativeBlock | null;
  ads: AdsSummary | null;
  spendRevenue: { platform: string; spend: number; revenue: number }[];
  roasTrend: RoasPoint[];
  tripadvisor: TripadvisorSummary | null;
  tripadvisorNarrative: NarrativeBlock | null;
  narrative: NarrativeBlock | null;
}

const MEAL_ORDER = ["BREAKFAST", "LUNCH", "DINNER"];

/** Bucket a free-text F&B source name into In-House / Outsider / Platform. */
function classifyFnbSource(name: string): FnbSourceCategory {
  const n = name.toLowerCase();
  if (/chope|grab|gojek|go-?food|traveloka|delivery|online/.test(n))
    return "PLATFORM";
  if (/in.?house|house|hotel|villa|resident|guest|stay/.test(n))
    return "IN_HOUSE";
  return "OUTSIDER";
}

/** Aggregated data for the Restaurant page (ads + tripadvisor scoped to RESTAURANT). */
export async function getRestaurantPageData(
  propertyCode: string,
  period: string,
): Promise<RestaurantPageData | null> {
  noStore();
  const selectedDate = periodToDate(period);
  const property = await prisma.property.findUnique({
    where: { code: propertyCode },
    include: {
      periods: {
        where: { period: { lte: selectedDate } },
        orderBy: { period: "desc" },
        take: 6,
        include: {
          fnbSales: true,
          fnbSources: true,
          fnbAcquisition: true,
          fnbAcquisitionDaily: true,
          chopeReports: true,
          chopeDaily: true,
          gokaiReports: true,
          adsPerformance: { where: { unit: "RESTAURANT" } },
          tripadvisorMetrics: { where: { unit: "RESTAURANT" } },
          narrativeContent: {
            where: {
              section: {
                in: [
                  "RESTAURANT_OVERVIEW",
                  "ACQUISITION_SPLIT",
                  "CHOPE_SUMMARY",
                  "GOKAI_SUMMARY",
                  "TRIPADVISOR_SUMMARY",
                ],
              },
            },
          },
        },
      },
    },
  });

  if (!property) return null;

  const base = {
    property: {
      code: property.code,
      name: property.name,
      area: property.area,
      restaurantName: property.restaurantName,
    },
    period,
  };

  const current = property.periods.find(
    (p) => p.period.getTime() === selectedDate.getTime(),
  );
  if (!current) {
    return {
      ...base,
      hasData: false,
      status: null,
      overview: null,
      meals: [],
      restaurantRevenueActual: 0,
      restaurantRevenueBudget: 0,
      sources: [],
      acquisition: [],
      acquisitionDaily: [],
      acquisitionNarrative: null,
      chope: null,
      chopeDaily: [],
      chopeNarrative: null,
      gokai: null,
      gokaiNarrative: null,
      ads: null,
      spendRevenue: [],
      roasTrend: [],
      tripadvisor: null,
      tripadvisorNarrative: null,
      narrative: null,
    };
  }
  const previous = property.periods.find(
    (p) => p.period.getTime() < selectedDate.getTime(),
  );

  // Meal-period performance
  const mealSorted = [...current.fnbSales].sort(
    (a, b) =>
      MEAL_ORDER.indexOf(a.mealPeriod) - MEAL_ORDER.indexOf(b.mealPeriod),
  );
  const restaurantRevenueActual = mealSorted.reduce(
    (s, m) => s + m.revenueActual.toNumber(),
    0,
  );
  const restaurantRevenueBudget = mealSorted.reduce(
    (s, m) => s + m.revenueBudget.toNumber(),
    0,
  );
  const meals: MealRow[] = mealSorted.map((m) => {
    const revenueActual = m.revenueActual.toNumber();
    const revenueBudget = m.revenueBudget.toNumber();
    return {
      meal: m.mealPeriod,
      coversActual: m.coversActual,
      coversBudget: m.coversBudget,
      revenueActual,
      revenueBudget,
      avgCheckActual: avgCheck(revenueActual, m.coversActual),
      avgCheckBudget: avgCheck(revenueBudget, m.coversBudget),
      pctOfRevenue:
        restaurantRevenueActual > 0
          ? (revenueActual / restaurantRevenueActual) * 100
          : 0,
    };
  });

  const coversActual = mealSorted.reduce((s, m) => s + m.coversActual, 0);
  const coversBudget = mealSorted.reduce((s, m) => s + m.coversBudget, 0);
  const overview =
    mealSorted.length > 0
      ? {
          covers: { actual: coversActual, budget: coversBudget },
          revenue: {
            actual: restaurantRevenueActual,
            budget: restaurantRevenueBudget,
          },
          avgCheckActual: avgCheck(restaurantRevenueActual, coversActual),
          avgCheckBudget: avgCheck(restaurantRevenueBudget, coversBudget),
          revenueAchievementPct: achievementPct(
            restaurantRevenueActual,
            restaurantRevenueBudget,
          ),
        }
      : null;

  // Source of booking
  const totalPersons = current.fnbSources.reduce((s, r) => s + r.persons, 0);
  const sources: SourceRow[] = [...current.fnbSources]
    .map((r) => {
      const revenue = r.revenue.toNumber();
      return {
        sourceName: r.sourceName,
        category: classifyFnbSource(r.sourceName),
        persons: r.persons,
        revenue,
        avgCheck: avgCheck(revenue, r.persons),
        pctPersons: totalPersons > 0 ? (r.persons / totalPersons) * 100 : 0,
      };
    })
    .sort((a, b) => b.revenue - a.revenue);

  // Acquisition mix (free-text channel, stored as ratios → display percents).
  const acquisition: AcqRow[] = [...current.fnbAcquisition]
    .sort(
      (a, b) =>
        channelSortKey(a.channel) - channelSortKey(b.channel) ||
        a.channel.localeCompare(b.channel),
    )
    .map((r) => ({
      channel: r.channel,
      label: channelLabel(r.channel),
      bookingsPct: r.bookingsPct.toNumber() * 100,
      coversPct: r.coversPct.toNumber() * 100,
    }));

  // Daily cover vs booking (the "Cover vs Booking" chart), sorted by day.
  const acquisitionDaily: AcqDailyPoint[] = [...current.fnbAcquisitionDaily]
    .sort((a, b) => a.day - b.day)
    .map((d) => ({ day: d.day, bookings: d.bookings, covers: d.covers }));

  // Chope
  const chopeRow = current.chopeReports[0];
  const chope: ChopeSummary | null = chopeRow
    ? {
        fulfilledBookings: chopeRow.fulfilledBookings,
        fulfilledCovers: chopeRow.fulfilledCovers,
        cancelledBookings: chopeRow.cancelledBookings,
        cancelledCovers: chopeRow.cancelledCovers,
        noShows: chopeRow.noShows,
        noShowCovers: chopeRow.noShowCovers,
        upcomingBookings: chopeRow.upcomingBookings,
        upcomingCovers: chopeRow.upcomingCovers,
        walkinBookings: chopeRow.walkinBookings,
        walkinCovers: chopeRow.walkinCovers,
        revenue: chopeRow.revenue.toNumber(),
        platformBookings: chopeRow.platformBookings,
        platformCovers: chopeRow.platformCovers,
        directBookings: chopeRow.directBookings,
        directCovers: chopeRow.directCovers,
        averagePartySize:
          chopeRow.fulfilledBookings > 0
            ? chopeRow.fulfilledCovers / chopeRow.fulfilledBookings
            : null,
        revenuePctGiven:
          chopeRow.revenuePct != null ? chopeRow.revenuePct.toNumber() : null,
        // Prefer the given % from the screenshot; else derive from revenue.
        pctOfRestaurantRevenue:
          chopeRow.revenuePct != null
            ? chopeRow.revenuePct.toNumber()
            : restaurantRevenueActual > 0
              ? (chopeRow.revenue.toNumber() / restaurantRevenueActual) * 100
              : null,
      }
    : null;

  // Daily online bookings by source (Chope/Grab vs restaurant channels).
  const chopeDaily: ChopeDailyPoint[] = [...current.chopeDaily]
    .sort((a, b) => a.day - b.day)
    .map((d) => ({
      day: d.day,
      platformBookings: d.platformBookings,
      directBookings: d.directBookings,
    }));

  // Gokai (prefer RESTAURANT unit, fall back to HOTEL)
  const pickGokai = (p: typeof current | undefined) =>
    p?.gokaiReports.find((g) => g.unit === "RESTAURANT") ??
    p?.gokaiReports.find((g) => g.unit === "HOTEL");
  const gCur = pickGokai(current);
  let gokai: GokaiSummary | null = null;
  if (gCur) {
    const gPrev = previous?.gokaiReports.find((g) => g.unit === gCur.unit);
    const rep = (d: Prisma.Decimal | null) => (d != null ? d.toNumber() : null);
    // Prefer the MoM % reported on the Gokai dashboard; else compute it from the
    // previous period when that exists.
    const momOf = (
      reported: number | null,
      cur: number,
      prev: number | undefined,
    ) =>
      reported != null
        ? reported
        : prev === undefined
          ? null
          : momChange(cur, prev);
    gokai = {
      unit: gCur.unit,
      metrics: [
        {
          key: "signups",
          label: "Guests Added",
          value: gCur.signups,
          format: "number",
          mom: momOf(rep(gCur.signupsMom), gCur.signups, gPrev?.signups),
          reportedMom: rep(gCur.signupsMom),
        },
        {
          key: "openRate",
          label: "Guest Journey Open Rate",
          value: gCur.openRatePct.toNumber() * 100,
          format: "pct",
          mom: momOf(
            rep(gCur.openRateMom),
            gCur.openRatePct.toNumber(),
            gPrev?.openRatePct.toNumber(),
          ),
          reportedMom: rep(gCur.openRateMom),
        },
        {
          key: "ctr",
          label: "Guest Journey Click-through Rate",
          value: gCur.ctrPct.toNumber() * 100,
          format: "pct",
          mom: momOf(
            rep(gCur.ctrMom),
            gCur.ctrPct.toNumber(),
            gPrev?.ctrPct.toNumber(),
          ),
          reportedMom: rep(gCur.ctrMom),
        },
        {
          key: "survey",
          label: "Pre-arrival Survey Completion",
          value: gCur.surveyCompletionPct.toNumber() * 100,
          format: "pct",
          mom: momOf(
            rep(gCur.surveyMom),
            gCur.surveyCompletionPct.toNumber(),
            gPrev?.surveyCompletionPct.toNumber(),
          ),
          reportedMom: rep(gCur.surveyMom),
        },
        {
          key: "upsellSales",
          label: "Upsell Sales",
          value: gCur.upsellSales,
          format: "number",
          mom: momOf(
            rep(gCur.upsellSalesMom),
            gCur.upsellSales,
            gPrev?.upsellSales,
          ),
          reportedMom: rep(gCur.upsellSalesMom),
        },
        {
          key: "upsellRevenue",
          label: "Upsell Revenue",
          value: gCur.upsellRevenue.toNumber(),
          format: "idr",
          mom: momOf(
            rep(gCur.upsellRevenueMom),
            gCur.upsellRevenue.toNumber(),
            gPrev?.upsellRevenue.toNumber(),
          ),
          reportedMom: rep(gCur.upsellRevenueMom),
        },
      ],
    };
  }

  // Ads (unit=RESTAURANT), oldest → newest for the ROAS trend
  const asc = [...property.periods].reverse();
  const { ads, spendRevenue, roasTrend } = buildAdsBlock(
    current.adsPerformance,
    asc,
  );

  // Tripadvisor (unit=RESTAURANT). Rank/rating + all engagement metrics come from
  // the row. MoM is ONLY the Tripadvisor report's own "vs previous period" % — we
  // do not compute a month-over-month, so a metric the report shows without an
  // arrow (new reviews, etc.) simply shows no change, matching the report.
  const tripadvisor = buildTripadvisorSummary(
    current.tripadvisorMetrics[0],
    property.area,
    "restaurants",
  );

  const narrAt = (section: string) => {
    const n = current.narrativeContent.find((x) => x.section === section);
    return n ? { content: n.content, aiGenerated: n.aiGenerated } : null;
  };
  const narrative = narrAt("RESTAURANT_OVERVIEW");
  const acquisitionNarrative = narrAt("ACQUISITION_SPLIT");
  const chopeNarrative = narrAt("CHOPE_SUMMARY");
  const gokaiNarrative = narrAt("GOKAI_SUMMARY");
  const tripadvisorNarrative = narrAt("TRIPADVISOR_SUMMARY");

  return {
    ...base,
    hasData: true,
    status: current.status,
    overview,
    meals,
    restaurantRevenueActual,
    restaurantRevenueBudget,
    sources,
    acquisition,
    acquisitionDaily,
    acquisitionNarrative,
    chope,
    chopeDaily,
    chopeNarrative,
    gokai,
    gokaiNarrative,
    ads,
    spendRevenue,
    roasTrend,
    tripadvisor,
    tripadvisorNarrative,
    narrative,
  };
}

// ─── Spa & Wellness page (aggregated) ────────────────────────────────────────

export interface SpaSegmentRow {
  segment: string; // IN_HOUSE | OUTSIDE | INCLUSION
  coversActual: number;
  coversBudget: number;
  revenueActual: number;
  revenueBudget: number;
  avgCheckActual: number | null;
  avgCheckBudget: number | null;
}

export interface SpaTreatmentRow {
  rank: number;
  treatmentName: string;
  count: number;
  revenue: number;
  avgPrice: number | null;
}

export interface SpaPageData {
  property: { code: string; name: string; area: string; spaName: string };
  period: string;
  hasData: boolean;
  status: string | null;
  overview: {
    covers: MetricAB;
    revenue: MetricAB;
    avgCheckActual: number | null;
    avgCheckBudget: number | null;
    revenueAchievementPct: number | null;
  } | null;
  segments: SpaSegmentRow[];
  treatments: SpaTreatmentRow[];
  /** Every treatment (unsliced), for the edit/upload grid so a re-save keeps
   * treatments ranked below the top 10. */
  treatmentsAll: SpaTreatmentRow[];
  ads: AdsSummary | null;
  spendRevenue: { platform: string; spend: number; revenue: number }[];
  roasTrend: RoasPoint[];
  gokai: GokaiSummary | null;
  tripadvisor: TripadvisorSummary | null;
  narrative: NarrativeBlock | null;
  gokaiNarrative: NarrativeBlock | null;
  tripadvisorNarrative: NarrativeBlock | null;
}

const SPA_SEGMENT_ORDER = ["IN_HOUSE", "OUTSIDE", "INCLUSION"];

/** Aggregated data for the Spa & Wellness page (ads scoped to SPA). */
export async function getSpaPageData(
  propertyCode: string,
  period: string,
): Promise<SpaPageData | null> {
  noStore();
  const selectedDate = periodToDate(period);
  const property = await prisma.property.findUnique({
    where: { code: propertyCode },
    include: {
      periods: {
        where: { period: { lte: selectedDate } },
        orderBy: { period: "desc" },
        take: 6,
        include: {
          spaSales: true,
          spaTreatments: { orderBy: { revenue: "desc" } },
          gokaiReports: true,
          adsPerformance: { where: { unit: "SPA" } },
          tripadvisorMetrics: { where: { unit: "SPA" } },
          narrativeContent: {
            where: {
              section: {
                in: [
                  "SPA_OVERVIEW",
                  "GOKAI_SPA_SUMMARY",
                  "TRIPADVISOR_SPA_SUMMARY",
                ],
              },
            },
          },
        },
      },
    },
  });

  if (!property) return null;

  const base = {
    property: {
      code: property.code,
      name: property.name,
      area: property.area,
      spaName: property.spaName,
    },
    period,
  };

  const current = property.periods.find(
    (p) => p.period.getTime() === selectedDate.getTime(),
  );
  if (!current) {
    return {
      ...base,
      hasData: false,
      status: null,
      overview: null,
      segments: [],
      treatments: [],
      treatmentsAll: [],
      ads: null,
      spendRevenue: [],
      roasTrend: [],
      gokai: null,
      tripadvisor: null,
      narrative: null,
      gokaiNarrative: null,
      tripadvisorNarrative: null,
    };
  }
  const previous = property.periods.find(
    (p) => p.period.getTime() < selectedDate.getTime(),
  );

  // Guest-segment performance
  const segSorted = [...current.spaSales].sort(
    (a, b) =>
      SPA_SEGMENT_ORDER.indexOf(a.guestSegment) -
      SPA_SEGMENT_ORDER.indexOf(b.guestSegment),
  );
  const segments: SpaSegmentRow[] = segSorted.map((s) => {
    const revenueActual = s.revenueActual.toNumber();
    const revenueBudget = s.revenueBudget.toNumber();
    return {
      segment: s.guestSegment,
      coversActual: s.coversActual,
      coversBudget: s.coversBudget,
      revenueActual,
      revenueBudget,
      avgCheckActual: avgCheck(revenueActual, s.coversActual),
      avgCheckBudget: avgCheck(revenueBudget, s.coversBudget),
    };
  });

  const coversActual = segments.reduce((s, r) => s + r.coversActual, 0);
  const coversBudget = segments.reduce((s, r) => s + r.coversBudget, 0);
  const revenueActual = segments.reduce((s, r) => s + r.revenueActual, 0);
  const revenueBudget = segments.reduce((s, r) => s + r.revenueBudget, 0);
  const overview =
    segments.length > 0
      ? {
          covers: { actual: coversActual, budget: coversBudget },
          revenue: { actual: revenueActual, budget: revenueBudget },
          avgCheckActual: avgCheck(revenueActual, coversActual),
          avgCheckBudget: avgCheck(revenueBudget, coversBudget),
          revenueAchievementPct: achievementPct(revenueActual, revenueBudget),
        }
      : null;

  // Top treatments (full list for editing; the display uses the top 10)
  const treatmentsAll: SpaTreatmentRow[] = current.spaTreatments.map((t, i) => {
    const revenue = t.revenue.toNumber();
    return {
      rank: i + 1,
      treatmentName: t.treatmentName,
      count: t.treatmentCount,
      revenue,
      avgPrice: avgCheck(revenue, t.treatmentCount),
    };
  });
  const treatments: SpaTreatmentRow[] = treatmentsAll.slice(0, 10);

  // Ads (unit=SPA)
  const asc = [...property.periods].reverse();
  const { ads, spendRevenue, roasTrend } = buildAdsBlock(
    current.adsPerformance,
    asc,
  );

  // Gokai (prefer SPA unit, fall back to HOTEL) — product/upsell focus
  const pickGokai = (p: typeof current | undefined) =>
    p?.gokaiReports.find((g) => g.unit === "SPA") ??
    p?.gokaiReports.find((g) => g.unit === "HOTEL");
  const gCur = pickGokai(current);
  let gokai: GokaiSummary | null = null;
  if (gCur) {
    const gPrev = previous?.gokaiReports.find((g) => g.unit === gCur.unit);
    const rep = (d: Prisma.Decimal | null) => (d != null ? d.toNumber() : null);
    // Prefer the MoM % reported on each Gokai card (e.g. Product Views
    // "+87.5% from last month"); else compute it from the previous period.
    const momOf = (
      reported: number | null,
      cur: number,
      prev: number | undefined,
    ) =>
      reported != null
        ? reported
        : prev === undefined
          ? null
          : momChange(cur, prev);
    gokai = {
      unit: gCur.unit,
      metrics: [
        {
          key: "productViews",
          label: "Product Views",
          value: gCur.productViews,
          format: "number",
          mom: momOf(
            rep(gCur.productViewsMom),
            gCur.productViews,
            gPrev?.productViews,
          ),
          reportedMom: rep(gCur.productViewsMom),
        },
        {
          key: "upsellSales",
          label: "Upsell Sales",
          value: gCur.upsellSales,
          format: "number",
          mom: momOf(
            rep(gCur.upsellSalesMom),
            gCur.upsellSales,
            gPrev?.upsellSales,
          ),
          reportedMom: rep(gCur.upsellSalesMom),
        },
        {
          key: "upsellRevenue",
          label: "Upsell Revenue",
          value: gCur.upsellRevenue.toNumber(),
          format: "idr",
          mom: momOf(
            rep(gCur.upsellRevenueMom),
            gCur.upsellRevenue.toNumber(),
            gPrev?.upsellRevenue.toNumber(),
          ),
          reportedMom: rep(gCur.upsellRevenueMom),
        },
        {
          key: "refunds",
          label: "Refunds",
          value: gCur.refunds,
          format: "number",
          mom: momOf(rep(gCur.refundsMom), gCur.refunds, gPrev?.refunds),
          reportedMom: rep(gCur.refundsMom),
        },
      ],
    };
  }

  const narrBlock = (section: string): NarrativeBlock | null => {
    const n = current.narrativeContent.find((x) => x.section === section);
    return n ? { content: n.content, aiGenerated: n.aiGenerated } : null;
  };
  // Tripadvisor (unit=SPA; a spa listing has no menu views)
  const tripadvisor = buildTripadvisorSummary(
    current.tripadvisorMetrics[0],
    property.area,
    "Spas & Wellness",
    { includeMenuViews: false },
  );

  const narrative = narrBlock("SPA_OVERVIEW");
  const gokaiNarrative = narrBlock("GOKAI_SPA_SUMMARY");
  const tripadvisorNarrative = narrBlock("TRIPADVISOR_SPA_SUMMARY");

  return {
    ...base,
    hasData: true,
    status: current.status,
    overview,
    segments,
    treatments,
    treatmentsAll,
    ads,
    spendRevenue,
    roasTrend,
    gokai,
    tripadvisor,
    narrative,
    gokaiNarrative,
    tripadvisorNarrative,
  };
}

// ─── Market Intelligence & Forecast page (aggregated) ────────────────────────

export interface PaceRow {
  targetMonth: string; // yyyy-mm
  monthLabel: string; // "Jul"
  otbOcc: number; // percent (latest snapshot)
  prevOcc: number | null; // percent (previous snapshot)
  pickup: number | null; // points (otb − prev)
  marketDemand: number | null; // percent
  note: string;
  snapshotDate: string; // ISO date
}

export interface RevenueForecastRow {
  month: string;
  monthLabel: string;
  forecastRevenue: number | null;
  budgetRevenue: number | null;
  gap: number | null;
  cumulativeGap: number | null;
}

export interface MarketSupplyCard {
  areaName: string;
  propertiesCount: number;
  propertiesCountLastYear: number | null;
  yoyPct: number | null;
  trend: number[];
}

export interface MarketAlert {
  kind: "below_demand" | "negative_pickup";
  month: string;
  message: string;
}

export interface MarketAreaPoint {
  month: string; // "YYYY-MM"
  monthLabel: string; // short month for the chart x-axis, e.g. "Oct"
  propertyRoomNights: number;
  marketRoomNights: number;
  propertyAdr: number;
  marketAdr: number;
}

export interface BookingWindowBucketPoint {
  bucket: string;
  propertySharePct: number;
  marketSharePct: number;
  propertyAdr: number;
  marketAdr: number;
}

export interface BookingWindowData {
  windowLabel: string;
  dataAsOf: string | null; // ISO date "YYYY-MM-DD"
  totalBookedRooms: number;
  buckets: BookingWindowBucketPoint[];
}

export interface BookingOverviewData {
  windowLabel: string;
  dataAsOf: string | null; // ISO date
  searchResultsViews: number;
  searchResultsViewsVsMkt: number | null;
  propertyPageVisits: number;
  propertyPageVisitsVsMkt: number | null;
  bookingsMade: number;
  bookingsMadeVsMkt: number | null;
  searchToPagePct: number;
  searchToPageMarketPct: number | null;
  searchToPageVsMkt: number | null;
  pageToBookingPct: number;
  pageToBookingMarketPct: number | null;
  pageToBookingVsMkt: number | null;
  availabilityPct: number;
  availabilityVsMkt: number | null;
  availability: {
    month: string;
    monthLabel: string;
    yourPct: number;
    marketPct: number;
  }[];
}

export interface SojernChartRow {
  month: string;
  [year: string]: number | string | null;
}

export interface SojernData {
  destination: string;
  originCountry: string;
  eventType: string;
  timePeriod: string;
  baselineLabel: string;
  years: number[];
  flight: SojernChartRow[];
  hotel: SojernChartRow[];
  /** Flat points for seeding the editor. */
  points: { metric: string; year: number; month: number; valuePct: number }[];
}

export interface MarketPageData {
  property: { code: string; name: string; area: string; roomCount: number };
  period: string;
  hasData: boolean;
  status: string | null;
  pace: PaceRow[];
  paceAsOf: string | null;
  forecasts: ForecastPoint[];
  revenueForecast: RevenueForecastRow[];
  revenueForecastCumulativeGap: number | null;
  supply: MarketSupplyCard[];
  demandRange: { min: number; max: number } | null;
  marketArea: MarketAreaPoint[];
  bookingWindow: BookingWindowData | null;
  bookingOverview: BookingOverviewData | null;
  sojern: SojernData | null;
  narrative: NarrativeBlock | null;
  marketAreaNarrative: NarrativeBlock | null;
  bookingWindowNarrative: NarrativeBlock | null;
  bookingOverviewNarrative: NarrativeBlock | null;
  sojernNarrative: NarrativeBlock | null;
  alerts: MarketAlert[];
}

/** Aggregated data for the Market Intelligence & Forecast page. */
export async function getMarketPageData(
  propertyCode: string,
  period: string,
): Promise<MarketPageData | null> {
  noStore();
  const property = await prisma.property.findUnique({
    where: { code: propertyCode },
    include: {
      periods: {
        where: { period: periodToDate(period) },
        take: 1,
        include: {
          bookingPace: true,
          forecasts: { orderBy: { targetMonth: "asc" }, take: 6 },
          marketSupply: { orderBy: { areaName: "asc" } },
          marketAreaStats: { orderBy: { statMonth: "asc" } },
          bookingWindowStats: true,
          bookingOverview: true,
          bookingOverviewAvail: { orderBy: { statMonth: "asc" } },
          sojernOverview: true,
          sojernIndexPoints: true,
          narrativeContent: {
            where: {
              section: {
                in: [
                  "MARKET_INTEL",
                  "MARKET_AREA_SUMMARY",
                  "BOOKING_WINDOW_SUMMARY",
                  "BOOKING_OVERVIEW_SUMMARY",
                  "SOJERN_SUMMARY",
                ],
              },
            },
          },
        },
      },
    },
  });

  if (!property) return null;

  const base = {
    property: {
      code: property.code,
      name: property.name,
      area: property.area,
      roomCount: property.roomCount,
    },
    period,
  };

  const rp = property.periods[0];
  if (!rp) {
    return {
      ...base,
      hasData: false,
      status: null,
      pace: [],
      paceAsOf: null,
      forecasts: [],
      revenueForecast: [],
      revenueForecastCumulativeGap: null,
      supply: [],
      demandRange: null,
      marketArea: [],
      bookingWindow: null,
      bookingOverview: null,
      sojern: null,
      narrative: null,
      marketAreaNarrative: null,
      bookingWindowNarrative: null,
      bookingOverviewNarrative: null,
      sojernNarrative: null,
      alerts: [],
    };
  }

  // Booking pace — keep the latest snapshot per target month, next 6 months.
  const paceByMonth = new Map<string, (typeof rp.bookingPace)[number]>();
  for (const bp of rp.bookingPace) {
    const key = dateToPeriod(bp.targetMonth);
    const existing = paceByMonth.get(key);
    if (
      !existing ||
      bp.snapshotDate.getTime() > existing.snapshotDate.getTime()
    ) {
      paceByMonth.set(key, bp);
    }
  }
  const pace: PaceRow[] = [...paceByMonth.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .slice(0, 6)
    .map(([key, bp]) => {
      const otbOcc = bp.occupancyOnBooks.toNumber() * 100;
      const prevOcc = bp.previousSnapshotOcc
        ? bp.previousSnapshotOcc.toNumber() * 100
        : null;
      const marketDemand = bp.marketDemandPct
        ? bp.marketDemandPct.toNumber() * 100
        : null;
      return {
        targetMonth: key,
        monthLabel: periodMonthShort(key),
        otbOcc,
        prevOcc,
        pickup: prevOcc !== null ? otbOcc - prevOcc : null,
        marketDemand,
        note: bp.note,
        snapshotDate: bp.snapshotDate.toISOString(),
      };
    });
  const paceAsOf = pace.length
    ? pace.reduce(
        (m, r) => (r.snapshotDate > m ? r.snapshotDate : m),
        pace[0]!.snapshotDate,
      )
    : null;

  // 6-month occupancy forecast
  const forecasts: ForecastPoint[] = rp.forecasts.map((f) => ({
    month: dateToPeriod(f.targetMonth),
    forecastOcc: f.forecastOccPct ? f.forecastOccPct.toNumber() * 100 : null,
    lastYearOcc: f.lastYearOccPct ? f.lastYearOccPct.toNumber() * 100 : null,
    marketDemand: f.marketDemandPct ? f.marketDemandPct.toNumber() * 100 : null,
  }));

  // Revenue forecast vs budget (with running cumulative gap)
  let cum = 0;
  const revenueForecast: RevenueForecastRow[] = rp.forecasts
    .filter((f) => f.forecastRevenue !== null || f.budgetRevenue !== null)
    .map((f) => {
      const fr = f.forecastRevenue ? f.forecastRevenue.toNumber() : null;
      const br = f.budgetRevenue ? f.budgetRevenue.toNumber() : null;
      const gap = fr !== null && br !== null ? fr - br : null;
      if (gap !== null) cum += gap;
      const monthKey = dateToPeriod(f.targetMonth);
      return {
        month: monthKey,
        monthLabel: periodMonthShort(monthKey),
        forecastRevenue: fr,
        budgetRevenue: br,
        gap,
        cumulativeGap: gap !== null ? cum : null,
      };
    });
  const revenueForecastCumulativeGap = revenueForecast.length ? cum : null;

  // Demand range across forecast + pace
  const demandVals = [
    ...forecasts.map((f) => f.marketDemand),
    ...pace.map((p) => p.marketDemand),
  ].filter((v): v is number => v !== null);
  const demandRange = demandVals.length
    ? { min: Math.min(...demandVals), max: Math.max(...demandVals) }
    : null;

  // Supply context
  const supply: MarketSupplyCard[] = rp.marketSupply.map((m) => {
    const ly = m.propertiesCountLastYear;
    return {
      areaName: m.areaName,
      propertiesCount: m.propertiesCount,
      propertiesCountLastYear: ly ?? null,
      yoyPct: ly !== null && ly > 0 ? momChange(m.propertiesCount, ly) : null,
      trend: ly !== null ? [ly, m.propertiesCount] : [m.propertiesCount],
    };
  });

  // Rule-based alerts
  const alerts: MarketAlert[] = [];
  for (const p of pace) {
    if (p.marketDemand !== null && p.marketDemand - p.otbOcc > 15) {
      alerts.push({
        kind: "below_demand",
        month: p.monthLabel,
        message: `${p.monthLabel}: on-the-books ${p.otbOcc.toFixed(0)}% is ${(p.marketDemand - p.otbOcc).toFixed(0)} pts below market demand (${p.marketDemand.toFixed(0)}%)`,
      });
    }
    if (p.pickup !== null && p.pickup < 0) {
      alerts.push({
        kind: "negative_pickup",
        month: p.monthLabel,
        message: `${p.monthLabel}: pickup ${p.pickup.toFixed(1)} pts since the last snapshot`,
      });
    }
  }

  // Booking.com Market Area Update — property vs market monthly series.
  const marketArea: MarketAreaPoint[] = rp.marketAreaStats.map((s) => {
    const month = dateToPeriod(s.statMonth);
    return {
      month,
      monthLabel: periodMonthShort(month),
      propertyRoomNights: s.propertyRoomNights,
      marketRoomNights: s.marketRoomNights,
      propertyAdr: s.propertyAdr.toNumber(),
      marketAdr: s.marketAdr.toNumber(),
    };
  });

  // Booking.com Booking Window — share & ADR by lead-time bucket (metadata is
  // repeated across the period's rows, so read it from the first).
  let bookingWindow: BookingWindowData | null = null;
  if (rp.bookingWindowStats.length > 0) {
    const first = rp.bookingWindowStats[0]!;
    const order = (b: string) => {
      const i = (BOOKING_WINDOW_BUCKETS as readonly string[]).indexOf(b);
      return i < 0 ? 99 : i;
    };
    const buckets: BookingWindowBucketPoint[] = [...rp.bookingWindowStats]
      .sort((a, b) => order(a.bucket) - order(b.bucket))
      .map((s) => ({
        bucket: s.bucket,
        propertySharePct: s.propertySharePct.toNumber(),
        marketSharePct: s.marketSharePct.toNumber(),
        propertyAdr: s.propertyAdr.toNumber(),
        marketAdr: s.marketAdr.toNumber(),
      }));
    bookingWindow = {
      windowLabel: first.windowLabel,
      dataAsOf: first.dataAsOf
        ? first.dataAsOf.toISOString().slice(0, 10)
        : null,
      totalBookedRooms: first.totalBookedRooms,
      buckets,
    };
  }

  // Booking.com Overview — search → booking funnel + availability trend.
  let bookingOverview: BookingOverviewData | null = null;
  if (rp.bookingOverview) {
    const bo = rp.bookingOverview;
    const rep = (d: Prisma.Decimal | null) => (d != null ? d.toNumber() : null);
    bookingOverview = {
      windowLabel: bo.windowLabel,
      dataAsOf: bo.dataAsOf ? bo.dataAsOf.toISOString().slice(0, 10) : null,
      searchResultsViews: bo.searchResultsViews,
      searchResultsViewsVsMkt: rep(bo.searchResultsViewsVsMkt),
      propertyPageVisits: bo.propertyPageVisits,
      propertyPageVisitsVsMkt: rep(bo.propertyPageVisitsVsMkt),
      bookingsMade: bo.bookingsMade,
      bookingsMadeVsMkt: rep(bo.bookingsMadeVsMkt),
      searchToPagePct: bo.searchToPagePct.toNumber(),
      searchToPageMarketPct: rep(bo.searchToPageMarketPct),
      searchToPageVsMkt: rep(bo.searchToPageVsMkt),
      pageToBookingPct: bo.pageToBookingPct.toNumber(),
      pageToBookingMarketPct: rep(bo.pageToBookingMarketPct),
      pageToBookingVsMkt: rep(bo.pageToBookingVsMkt),
      availabilityPct: bo.availabilityPct.toNumber(),
      availabilityVsMkt: rep(bo.availabilityVsMkt),
      availability: rp.bookingOverviewAvail.map((a) => {
        const month = dateToPeriod(a.statMonth);
        return {
          month,
          monthLabel: periodMonthShort(month),
          yourPct: a.yourPct.toNumber(),
          marketPct: a.marketPct.toNumber(),
        };
      }),
    };
  }

  // Sojern Market Overview — flight/hotel volume indices by year/month.
  let sojern: SojernData | null = null;
  if (rp.sojernOverview) {
    const so = rp.sojernOverview;
    const pts = rp.sojernIndexPoints.map((p) => ({
      metric: p.metric,
      year: p.year,
      month: p.month,
      valuePct: p.valuePct.toNumber(),
    }));
    const years = [...new Set(pts.map((p) => p.year))].sort((a, b) => a - b);
    const byKey = new Map(
      pts.map((p) => [`${p.metric}-${p.year}-${p.month}`, p.valuePct]),
    );
    const buildRows = (metric: string): SojernChartRow[] =>
      SOJERN_MONTH_LABELS.map((label, idx) => {
        const month = idx + 1;
        const row: SojernChartRow = { month: label };
        for (const y of years)
          row[String(y)] = byKey.get(`${metric}-${y}-${month}`) ?? null;
        return row;
      });
    sojern = {
      destination: so.destination,
      originCountry: so.originCountry,
      eventType: so.eventType,
      timePeriod: so.timePeriod,
      baselineLabel: so.baselineLabel,
      years,
      flight: buildRows(SOJERN_METRICS[0]),
      hotel: buildRows(SOJERN_METRICS[1]),
      points: pts,
    };
  }

  const narrFor = (section: string): NarrativeBlock | null => {
    const n = rp.narrativeContent.find((x) => x.section === section);
    return n ? { content: n.content, aiGenerated: n.aiGenerated } : null;
  };
  const narrative = narrFor("MARKET_INTEL");
  const marketAreaNarrative = narrFor("MARKET_AREA_SUMMARY");
  const bookingWindowNarrative = narrFor("BOOKING_WINDOW_SUMMARY");
  const bookingOverviewNarrative = narrFor("BOOKING_OVERVIEW_SUMMARY");
  const sojernNarrative = narrFor("SOJERN_SUMMARY");

  return {
    ...base,
    hasData: true,
    status: rp.status,
    pace,
    paceAsOf,
    forecasts,
    revenueForecast,
    revenueForecastCumulativeGap,
    supply,
    demandRange,
    marketArea,
    bookingWindow,
    bookingOverview,
    sojern,
    narrative,
    marketAreaNarrative,
    bookingWindowNarrative,
    bookingOverviewNarrative,
    sojernNarrative,
    alerts,
  };
}

// ─── Social Media & PR page (aggregated) ─────────────────────────────────────

type SocialMetricKey =
  | "impressions"
  | "reach"
  | "interactions"
  | "linkClicks"
  | "profileVisits"
  | "followersGained";

export interface SocialMetricCell {
  key: SocialMetricKey;
  label: string;
  /** null = not reported this period (e.g. a metric Metricool doesn't serve for
   *  this account) — rendered as "—" and excluded from MoM/trend/summary, so an
   *  unreported metric never shows a false −100% drop. */
  value: number | null;
  mom: number | null;
  trend: number[];
}

export interface SocialPlatformCard {
  platform: string;
  hasData: boolean;
  metrics: SocialMetricCell[];
  /** A prose paragraph describing this platform's month (reported metrics only,
   *  each with its value + MoM) — the per-platform summary shown on the page. */
  narrative: string | null;
}

export interface SocialUnitData {
  unit: string;
  hasData: boolean;
  platforms: SocialPlatformCard[];
  summary: string | null;
}

export interface InfluencerRow {
  id: string;
  handle: string;
  name: string;
  followers: number;
  origin: string;
  notes: string | null;
  imageUrl: string | null;
}

export interface SocialPageData {
  property: {
    code: string;
    name: string;
    area: string;
    restaurantName: string;
    spaName: string;
  };
  period: string;
  hasData: boolean;
  units: SocialUnitData[];
  influencers: InfluencerRow[];
}

const SOCIAL_UNITS = ["HOTEL", "RESTAURANT", "SPA"] as const;
const SOCIAL_PLATFORMS = [
  "INSTAGRAM",
  "FACEBOOK",
  "TIKTOK",
  "YOUTUBE",
] as const;
const SOCIAL_METRICS: { key: SocialMetricKey; label: string }[] = [
  { key: "impressions", label: "Impressions" },
  { key: "reach", label: "Reach" },
  { key: "interactions", label: "Interactions" },
  { key: "linkClicks", label: "Link Clicks" },
  { key: "profileVisits", label: "Profile Visits" },
  { key: "followersGained", label: "Followers Gained" },
];
const SUMMARY_UP: SocialMetricKey[] = [
  "reach",
  "interactions",
  "followersGained",
];
const SUMMARY_WATCH: SocialMetricKey[] = ["profileVisits", "linkClicks"];
const METRIC_PHRASE: Record<SocialMetricKey, string> = {
  impressions: "impressions",
  reach: "reach",
  interactions: "interactions",
  linkClicks: "link clicks",
  profileVisits: "profile visits",
  followersGained: "followers",
};

const SOCIAL_PLATFORM_LABEL: Record<string, string> = {
  INSTAGRAM: "Instagram",
  FACEBOOK: "Facebook",
  TIKTOK: "TikTok",
  YOUTUBE: "YouTube",
};

// Prose nouns + direction verbs for the per-platform narrative.
const SOC_NOUN: Record<SocialMetricKey, string> = {
  impressions: "impressions",
  reach: "reach",
  interactions: "content interactions",
  linkClicks: "link clicks",
  profileVisits: "profile visits",
  followersGained: "followers",
};
const SOC_VERB: Record<
  Exclude<SocialMetricKey, "followersGained">,
  { up: string; down: string; flat: string; none: string }
> = {
  impressions: {
    up: "rose to",
    down: "declined to",
    flat: "held at",
    none: "reached",
  },
  reach: {
    up: "increased to",
    down: "fell to",
    flat: "held at",
    none: "totalled",
  },
  interactions: {
    up: "climbed to",
    down: "eased to",
    flat: "held at",
    none: "came in at",
  },
  linkClicks: {
    up: "grew to",
    down: "dropped to",
    flat: "held at",
    none: "registered",
  },
  profileVisits: {
    up: "rose to",
    down: "slipped to",
    flat: "held at",
    none: "stood at",
  },
};

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Compact count for prose, e.g. 313423 → "313.4K", 1_106_039 → "1.1M". */
function socialCompact(n: number): string {
  const a = Math.abs(n);
  if (a >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (a >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return Math.round(n).toLocaleString("en-US");
}
/** " (+673.8%)" / " (−12.4%)" / "" when the MoM isn't available. */
function socialMomTag(mom: number | null): string {
  if (mom === null) return "";
  return ` (${mom > 0 ? "+" : mom < 0 ? "−" : ""}${Math.abs(mom).toFixed(1)}%)`;
}
function joinAnd(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? "";
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}`;
}

/**
 * A prose paragraph for one platform's month, built ONLY from reported metrics
 * (each with its exact value + MoM) — so the figures are always correct. Reads
 * like the Sales Highlight narrative (lead assessment, then each metric, then an
 * interpretive close). Returns null when the platform reported nothing.
 */
function buildPlatformNarrative(
  platformLabel: string,
  metrics: SocialMetricCell[],
  monthLabel: string,
): string | null {
  const reported = metrics.filter((m) => m.value !== null);
  if (reported.length === 0) return null;
  const withMom = reported.filter((m) => m.mom !== null);
  const up = withMom.filter((m) => (m.mom as number) > 0).length;
  const down = withMom.filter((m) => (m.mom as number) < 0).length;

  const clauses: string[] = [];
  for (const m of reported) {
    if (m.key === "followersGained") continue; // placed last, phrased specially
    const v = m.value as number;
    const verbs =
      SOC_VERB[m.key as Exclude<SocialMetricKey, "followersGained">];
    const verb =
      m.mom === null
        ? verbs.none
        : m.mom > 0.05
          ? verbs.up
          : m.mom < -0.05
            ? verbs.down
            : verbs.flat;
    clauses.push(
      `${SOC_NOUN[m.key]} ${verb} ${socialCompact(v)}${socialMomTag(m.mom)}`,
    );
  }
  const fol = reported.find((m) => m.key === "followersGained");
  if (fol) {
    const v = fol.value as number;
    const word = Math.abs(v) === 1 ? "follower" : "followers";
    clauses.push(
      v >= 0
        ? `the account gained ${socialCompact(v)} new ${word}${socialMomTag(fol.mom)}`
        : `the account lost ${socialCompact(Math.abs(v))} ${word}${socialMomTag(fol.mom)}`,
    );
  }

  let lead: string;
  let closing = "";
  if (withMom.length === 0) {
    lead = `Monthly ${platformLabel} performance for ${monthLabel}`;
  } else if (down === 0) {
    lead = `Monthly ${platformLabel} performance showed broad growth month-on-month`;
    closing = ", reflecting stronger visibility and audience engagement";
  } else if (up === 0) {
    lead = `Monthly ${platformLabel} performance softened across the board month-on-month`;
    closing = ", pointing to an opportunity to rebuild reach and engagement";
  } else if (up > down) {
    lead = `Monthly ${platformLabel} performance was mostly positive month-on-month`;
  } else if (down > up) {
    lead = `Monthly ${platformLabel} performance was mostly softer month-on-month`;
  } else {
    lead = `Monthly ${platformLabel} performance was mixed month-on-month`;
  }
  return `${lead}: ${joinAnd(clauses)}${closing}.`;
}

/** Aggregated data for the Social Media & PR page. */
export async function getSocialPageData(
  propertyCode: string,
  period: string,
): Promise<SocialPageData | null> {
  noStore();
  const selectedDate = periodToDate(period);
  const property = await prisma.property.findUnique({
    where: { code: propertyCode },
    include: {
      periods: {
        where: { period: { lte: selectedDate } },
        orderBy: { period: "desc" },
        take: 6,
        include: {
          socialMediaMetrics: true,
          influencerCollabs: true,
        },
      },
    },
  });

  if (!property) return null;

  const base = {
    property: {
      code: property.code,
      name: property.name,
      area: property.area,
      restaurantName: property.restaurantName,
      spaName: property.spaName,
    },
    period,
  };

  const current = property.periods.find(
    (p) => p.period.getTime() === selectedDate.getTime(),
  );
  if (!current) {
    return { ...base, hasData: false, units: [], influencers: [] };
  }
  const previous = property.periods.find(
    (p) => p.period.getTime() < selectedDate.getTime(),
  );
  const asc = [...property.periods].reverse();

  const pctStr = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;

  // A monthly social metric of 0 is treated as "not reported" (e.g. a metric
  // Metricool doesn't serve for this account): excluded from the value shown,
  // MoM, the trend and the summary, so it never reads as a false −100% drop.
  const reported = (n: number | null | undefined): number | null =>
    n === 0 || n == null ? null : n;

  const [py, pm] = period.split("-").map(Number);
  const monthLabel = `${MONTH_NAMES[(pm ?? 1) - 1] ?? ""} ${py ?? ""}`.trim();

  const units: SocialUnitData[] = SOCIAL_UNITS.map((unit) => {
    const platforms: SocialPlatformCard[] = SOCIAL_PLATFORMS.map((platform) => {
      const cur = current.socialMediaMetrics.find(
        (m) => m.unit === unit && m.platform === platform,
      );
      const prev = previous?.socialMediaMetrics.find(
        (m) => m.unit === unit && m.platform === platform,
      );
      const metrics: SocialMetricCell[] = SOCIAL_METRICS.map(
        ({ key, label }) => {
          const value = reported(cur?.[key]);
          const prevVal = reported(prev?.[key]);
          const trend = asc
            .map((p) =>
              reported(
                p.socialMediaMetrics.find(
                  (m) => m.unit === unit && m.platform === platform,
                )?.[key],
              ),
            )
            .filter((v): v is number => v !== null);
          return {
            key,
            label,
            value,
            mom:
              value !== null && prevVal !== null
                ? momChange(value, prevVal)
                : null,
            trend,
          };
        },
      );
      const narrative = buildPlatformNarrative(
        SOCIAL_PLATFORM_LABEL[platform] ?? platform,
        metrics,
        monthLabel,
      );
      return { platform, hasData: !!cur, metrics, narrative };
    });

    // Rule-based unit summary from platform-aggregated MoM. Only metrics that are
    // actually reported (non-zero) in BOTH months contribute — an unreported
    // metric (e.g. link clicks Metricool doesn't serve) is skipped, not a −100%.
    const curRows = current.socialMediaMetrics.filter((m) => m.unit === unit);
    const prevRows =
      previous?.socialMediaMetrics.filter((m) => m.unit === unit) ?? [];
    let summary: string | null = null;
    if (curRows.length > 0 && prevRows.length > 0) {
      const momOf = (key: SocialMetricKey): number | null => {
        const cs = curRows
          .map((m) => reported(m[key]))
          .filter((x): x is number => x !== null);
        const ps = prevRows
          .map((m) => reported(m[key]))
          .filter((x): x is number => x !== null);
        if (cs.length === 0 || ps.length === 0) return null;
        const c = cs.reduce((s, v) => s + v, 0);
        const p = ps.reduce((s, v) => s + v, 0);
        return p > 0 ? momChange(c, p) : null;
      };
      const ups = SUMMARY_UP.map((k) => ({ k, mom: momOf(k) }))
        .filter(
          (x): x is { k: SocialMetricKey; mom: number } =>
            x.mom !== null && x.mom > 0,
        )
        .sort((a, b) => b.mom - a.mom)
        .slice(0, 2);
      const downs = SUMMARY_WATCH.map((k) => ({ k, mom: momOf(k) }))
        .filter(
          (x): x is { k: SocialMetricKey; mom: number } =>
            x.mom !== null && x.mom < 0,
        )
        .sort((a, b) => a.mom - b.mom)
        .slice(0, 2);
      const parts: string[] = [];
      if (ups.length)
        parts.push(
          `Strong month: ${ups.map((x) => `${METRIC_PHRASE[x.k]} ${pctStr(x.mom)}`).join(", ")}`,
        );
      if (downs.length)
        parts.push(
          `watch: ${downs.map((x) => `${METRIC_PHRASE[x.k]} ${pctStr(x.mom)}`).join(", ")}`,
        );
      summary = parts.length ? `${parts.join("; ")}.` : null;
    }

    return {
      unit,
      hasData: platforms.some((pl) => pl.hasData),
      platforms,
      summary,
    };
  });

  const influencers: InfluencerRow[] = [...current.influencerCollabs]
    .sort((a, b) => a.sortOrder - b.sortOrder || b.followers - a.followers)
    .map((c) => ({
      id: c.id,
      handle: c.handle,
      name: c.name,
      followers: c.followers,
      origin: c.origin,
      notes: c.notes ?? null,
      imageUrl: c.imageUrl ?? null,
    }));

  return { ...base, hasData: true, units, influencers };
}

// ─── Action Plans & Promotions page (aggregated) ─────────────────────────────

export interface PlanSectionBlocks {
  current: NarrativeBlock | null;
  previous: NarrativeBlock | null;
}

export interface PromoImageRow {
  id: string;
  unit: string;
  imageUrl: string;
  caption: string | null;
  sortOrder: number;
}

export interface PlansPageData {
  property: {
    code: string;
    name: string;
    area: string;
    restaurantName: string;
    spaName: string;
  };
  period: string;
  hasData: boolean;
  sections: Record<string, PlanSectionBlocks>;
  /** Ongoing-promotion images grouped by unit (ROOMS / RESTAURANT / SPA / WELLNESS). */
  promoImages: Record<string, PromoImageRow[]>;
}

const PLAN_SECTIONS = [
  "ACTION_PLAN",
  "SALES_STRATEGY",
  "MARKETING_PLAN",
  "SOCIAL_PLAN",
  "CONSORTIA",
  "EMAIL_MARKETING",
  "MAGAZINE",
  "PR",
  "PROMOTIONS",
] as const;

/** Aggregated data for the Action Plans & Promotions page (current + previous). */
export async function getPlansPageData(
  propertyCode: string,
  period: string,
): Promise<PlansPageData | null> {
  noStore();
  const selectedDate = periodToDate(period);
  const property = await prisma.property.findUnique({
    where: { code: propertyCode },
    include: {
      periods: {
        where: { period: { lte: selectedDate } },
        orderBy: { period: "desc" },
        take: 2,
        include: {
          narrativeContent: { where: { section: { in: [...PLAN_SECTIONS] } } },
          promotionImages: { orderBy: { sortOrder: "asc" } },
        },
      },
    },
  });

  if (!property) return null;

  const base = {
    property: {
      code: property.code,
      name: property.name,
      area: property.area,
      restaurantName: property.restaurantName,
      spaName: property.spaName,
    },
    period,
  };

  const current = property.periods.find(
    (p) => p.period.getTime() === selectedDate.getTime(),
  );
  const previous = property.periods.find(
    (p) => p.period.getTime() < selectedDate.getTime(),
  );

  const toBlock = (
    n: { content: string; aiGenerated: boolean } | undefined,
  ): NarrativeBlock | null =>
    n ? { content: n.content, aiGenerated: n.aiGenerated } : null;

  const sections: Record<string, PlanSectionBlocks> = {};
  for (const sec of PLAN_SECTIONS) {
    sections[sec] = {
      current: toBlock(
        current?.narrativeContent.find((n) => n.section === sec),
      ),
      previous: toBlock(
        previous?.narrativeContent.find((n) => n.section === sec),
      ),
    };
  }

  const promoImages: Record<string, PromoImageRow[]> = {};
  for (const img of current?.promotionImages ?? []) {
    (promoImages[img.unit] ??= []).push({
      id: img.id,
      unit: img.unit,
      imageUrl: img.imageUrl,
      caption: img.caption ?? null,
      sortOrder: img.sortOrder,
    });
  }

  return { ...base, hasData: !!current, sections, promoImages };
}

// ─── Rooms ───────────────────────────────────────────────────────────────────

export interface RoomTypeRow {
  /** Display name — the saved code→name mapping, else the raw VHP code. */
  roomTypeName: string;
  /** Underlying VHP room code(s); shown as a subtitle when it differs. */
  roomCode: string;
  roomNightsActual: number;
  adrActual: number;
  revenueActual: number;
  pctOfRevenue: number;
}

/** Shared: resolve stored room-type rows to display names (merging codes that
 * map to the same name) and compute each row's share of room revenue. */
function toRoomTypeRows(
  raw: {
    roomTypeName: string;
    roomNightsActual: number;
    adrActual: Prisma.Decimal;
    revenueActual: Prisma.Decimal;
  }[],
  nameByCode: Map<string, string>,
): RoomTypeRow[] {
  const resolved = resolveRoomTypeNames(
    raw.map((r) => ({
      code: r.roomTypeName,
      roomNights: r.roomNightsActual,
      adr: r.adrActual.toNumber(),
      revenue: r.revenueActual.toNumber(),
    })),
    nameByCode,
  );
  const total = resolved.reduce((s, r) => s + r.revenue, 0);
  return resolved.map((r) => ({
    roomTypeName: r.roomTypeName,
    roomCode: r.roomCode,
    roomNightsActual: r.roomNights,
    adrActual: r.adr,
    revenueActual: r.revenue,
    pctOfRevenue: total > 0 ? (r.revenue / total) * 100 : 0,
  }));
}

export interface NationalityRow {
  rank: number;
  countryName: string;
  countryCode: string | null;
  roomNights: number;
}

export interface LosRow {
  losBucket: string;
  bookings: number;
  roomNights: number;
}

export interface AccountRow {
  accountName: string;
  accountType: string;
  roomNights: number;
  revenue: number;
}

export interface RoomsSummary {
  property: { code: string; name: string; area: string; roomCount: number };
  period: Date | null;
  segments: SegmentRow[];
  roomTypes: RoomTypeRow[];
  nationalities: NationalityRow[];
  lengthOfStay: LosRow[];
  accounts: AccountRow[];
}

const LOS_ORDER = ["1", "2", "3", "4", "5", "6", "7+"];

/** Rooms analytics for a property's most recent report period. */
export async function getRoomsSummary(
  propertyCode: string,
  period?: string,
  scope: "MTD" | "YTD" = "MTD",
): Promise<RoomsSummary | null> {
  noStore();
  const property = await prisma.property.findUnique({
    where: { code: propertyCode },
    include: {
      periods: {
        where: period ? { period: periodToDate(period) } : undefined,
        orderBy: { period: "desc" },
        take: 1,
        include: {
          segmentProduction: { where: { scope } },
          roomTypeProduction: true,
          nationality: { where: { scope }, orderBy: { roomNights: "desc" } },
          lengthOfStay: true,
          accountProduction: { orderBy: { revenue: "desc" } },
        },
      },
    },
  });

  if (!property) return null;

  const base = {
    property: {
      code: property.code,
      name: property.name,
      area: property.area,
      roomCount: property.roomCount,
    },
  };

  const rp = property.periods[0];
  if (!rp) {
    return {
      ...base,
      period: null,
      segments: [],
      roomTypes: [],
      nationalities: [],
      lengthOfStay: [],
      accounts: [],
    };
  }

  // Segments (fold ACTUAL/BUDGET into one row).
  const segMap = new Map<string, SegmentRow>();
  for (const row of rp.segmentProduction) {
    const existing =
      segMap.get(row.segmentName) ??
      ({
        segmentName: row.segmentName,
        actualRoomNights: 0,
        budgetRoomNights: 0,
        actualRevenue: 0,
        budgetRevenue: 0,
      } satisfies SegmentRow);
    if (row.series === "ACTUAL") {
      existing.actualRoomNights = row.roomNights;
      existing.actualRevenue = row.roomRevenue.toNumber();
    } else if (row.series === "BUDGET") {
      existing.budgetRoomNights = row.roomNights;
      existing.budgetRevenue = row.roomRevenue.toNumber();
    }
    segMap.set(row.segmentName, existing);
  }
  const segments = [...segMap.values()].sort(
    (a, b) =>
      Math.max(b.actualRevenue, b.budgetRevenue) -
      Math.max(a.actualRevenue, a.budgetRevenue),
  );

  const roomTypes = toRoomTypeRows(
    rp.roomTypeProduction,
    await getRoomTypeNameMap(property.code),
  );

  const nationalities: NationalityRow[] = rp.nationality.map((n, i) => ({
    rank: i + 1,
    countryName: n.countryName,
    countryCode: n.countryCode,
    roomNights: n.roomNights,
  }));

  const lengthOfStay: LosRow[] = [...rp.lengthOfStay]
    .sort(
      (a, b) => LOS_ORDER.indexOf(a.losBucket) - LOS_ORDER.indexOf(b.losBucket),
    )
    .map((l) => ({
      losBucket: l.losBucket,
      bookings: l.bookings,
      roomNights: l.roomNights,
    }));

  const accounts: AccountRow[] = rp.accountProduction.map((a) => ({
    accountName: a.accountName,
    accountType: a.accountType,
    roomNights: a.roomNights,
    revenue: a.revenue.toNumber(),
  }));

  return {
    ...base,
    period: rp.period,
    segments,
    roomTypes,
    nationalities,
    lengthOfStay,
    accounts,
  };
}
