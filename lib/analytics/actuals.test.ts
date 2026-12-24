import { describe, expect, it } from "vitest";

import {
  aggregateActuals,
  daysInMonth,
  normalizeOccupancy,
  recapScope,
  scopeYears,
  selectComparison,
  selectCurrent,
  type MonthlyActualRow,
} from "@/lib/analytics/actuals";
import type { AnalyticsFilter } from "@/lib/analytics/filter";

function row(partial: Partial<MonthlyActualRow> & Pick<MonthlyActualRow, "property" | "year" | "month">): MonthlyActualRow {
  return { rnSold: null, occupancy: null, adr: null, revpar: null, revenue: null, ...partial };
}

const baseFilter: AnalyticsFilter = {
  property: "BKDS",
  year: 2026,
  month: null,
  from: null,
  to: null,
  compare: "ly",
};

describe("daysInMonth", () => {
  it("handles month lengths incl. leap February", () => {
    expect(daysInMonth(2026, 1)).toBe(31);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2024, 2)).toBe(29); // leap year
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(daysInMonth(2026, 12)).toBe(31);
  });
});

describe("normalizeOccupancy", () => {
  it("keeps a 0–1 fraction as-is", () => {
    expect(normalizeOccupancy(0.7742)).toBeCloseTo(0.7742, 6);
    expect(normalizeOccupancy(1)).toBe(1);
  });
  it("divides a percent (>1.5) by 100", () => {
    expect(normalizeOccupancy(77.42)).toBeCloseTo(0.7742, 6);
    expect(normalizeOccupancy(100)).toBe(1);
  });
  it("returns null for null / non-finite", () => {
    expect(normalizeOccupancy(null)).toBeNull();
    expect(normalizeOccupancy(undefined)).toBeNull();
    expect(normalizeOccupancy(Number.NaN)).toBeNull();
  });
});

describe("aggregateActuals", () => {
  it("reproduces the stored PMS figure for one property-month", () => {
    // BKDS (18 rooms), January (31 days): 432 / (18×31=558) = 0.7742.
    const a = aggregateActuals([
      row({ property: "BKDS", year: 2026, month: 1, rnSold: 432, occupancy: 0.7742, adr: 1676853, revenue: 724400686 }),
    ]);
    expect(a.hasData).toBe(true);
    expect(a.roomNights).toBe(432);
    expect(a.roomRevenue).toBe(724400686);
    expect(a.occupancy).toBeCloseTo(432 / 558, 6); // 0.7742…
    expect(a.adr).toBeCloseTo(724400686 / 432, 2);
    expect(a.revpar).toBeCloseTo(724400686 / 558, 2);
  });

  it("sums revenue + RN and blends occupancy across months", () => {
    const a = aggregateActuals([
      row({ property: "BKDS", year: 2026, month: 1, rnSold: 432, revenue: 724400686, adr: 1676853 }),
      row({ property: "BKDS", year: 2026, month: 2, rnSold: 300, revenue: 500000000, adr: 1666666 }),
    ]);
    const cap = 18 * 31 + 18 * 28; // 1062
    expect(a.roomNights).toBe(732);
    expect(a.roomRevenue).toBe(1224400686);
    expect(a.occupancy).toBeCloseTo(732 / cap, 6);
    expect(a.adr).toBeCloseTo(1224400686 / 732, 2);
    expect(a.revpar).toBeCloseTo(1224400686 / cap, 2);
  });

  it("blends across properties for a group total (capacity per property)", () => {
    const a = aggregateActuals([
      row({ property: "BKDS", year: 2026, month: 1, rnSold: 432, revenue: 700000000, adr: 1620370 }),
      row({ property: "BKV", year: 2026, month: 1, rnSold: 200, revenue: 300000000, adr: 1500000 }),
    ]);
    const cap = 18 * 31 + 15 * 31; // BKDS + BKV
    expect(a.roomNights).toBe(632);
    expect(a.roomRevenue).toBe(1000000000);
    expect(a.occupancy).toBeCloseTo(632 / cap, 6);
  });

  it("accepts occupancy given as a percent", () => {
    const a = aggregateActuals([row({ property: "BKDS", year: 2026, month: 1, occupancy: 77.42 })]);
    expect(a.occupancy).toBeCloseTo(0.7742, 4);
    // occupancy-only row: sold derived, but revenue unknown → ADR/RevPAR null.
    expect(a.adr).toBeNull();
    expect(a.revpar).toBeNull();
    expect(a.roomNights).toBe(Math.round(0.7742 * 18 * 31));
  });

  it("derives sold room-nights from occupancy when rnSold is absent", () => {
    const a = aggregateActuals([row({ property: "BKDS", year: 2026, month: 1, occupancy: 0.5, revenue: 279000000 })]);
    expect(a.roomNights).toBe(279); // 0.5 × 558
    expect(a.roomRevenue).toBe(279000000);
    expect(a.adr).toBeCloseTo(279000000 / 279, 2);
  });

  it("returns an empty, no-data result for an empty or all-null set", () => {
    expect(aggregateActuals([]).hasData).toBe(false);
    const a = aggregateActuals([row({ property: "BKDS", year: 2026, month: 1 })]);
    expect(a.hasData).toBe(false);
    expect(a.occupancy).toBeNull();
    expect(a.roomRevenue).toBe(0);
  });
});

describe("recapScope", () => {
  it("year selection → that year vs the prior year", () => {
    const s = recapScope({ ...baseFilter, month: null });
    expect(s).toEqual({ kind: "year", year: 2026, compare: { year: 2025 } });
  });

  it("month selection, compare vs last year → prior-year same month", () => {
    const s = recapScope({ ...baseFilter, month: 6, compare: "ly" });
    expect(s).toEqual({ kind: "month", year: 2026, month: 6, compare: { year: 2025, month: 6 } });
  });

  it("month selection, compare vs previous period → previous month", () => {
    const s = recapScope({ ...baseFilter, month: 6, compare: "prev" });
    expect(s).toEqual({ kind: "month", year: 2026, month: 6, compare: { year: 2026, month: 5 } });
  });

  it("January vs previous period rolls back to December of the prior year", () => {
    const s = recapScope({ ...baseFilter, month: 1, compare: "prev" });
    expect(s).toEqual({ kind: "month", year: 2026, month: 1, compare: { year: 2025, month: 12 } });
  });

  it("year = all → all-years scope", () => {
    expect(recapScope({ ...baseFilter, year: "all" })).toEqual({ kind: "all" });
  });

  it("a custom date range is not sliceable from monthly PMS → custom", () => {
    expect(recapScope({ ...baseFilter, from: "2026-06-05", to: "2026-06-20" })).toEqual({ kind: "custom" });
  });
});

describe("scopeYears", () => {
  it("loads the period year and its comparison year", () => {
    expect(scopeYears({ kind: "month", year: 2026, month: 1, compare: { year: 2025, month: 12 } }, [])).toEqual([2026, 2025]);
    expect(scopeYears({ kind: "year", year: 2026, compare: { year: 2025 } }, [])).toEqual([2026, 2025]);
  });
  it("loads all present years for the all-years scope, none for custom", () => {
    expect(scopeYears({ kind: "all" }, [2026, 2025, 2024])).toEqual([2026, 2025, 2024]);
    expect(scopeYears({ kind: "custom" }, [2026])).toEqual([]);
  });
});

describe("selectCurrent / selectComparison", () => {
  const rows: MonthlyActualRow[] = [
    row({ property: "BKDS", year: 2026, month: 1, rnSold: 1 }),
    row({ property: "BKDS", year: 2026, month: 2, rnSold: 2 }),
    row({ property: "BKDS", year: 2025, month: 1, rnSold: 3 }),
  ];

  it("month scope picks the exact month and its comparison month", () => {
    const scope = recapScope({ ...baseFilter, month: 1, compare: "ly" });
    expect(selectCurrent(rows, scope).map((r) => r.rnSold)).toEqual([1]);
    expect(selectComparison(rows, scope).map((r) => r.rnSold)).toEqual([3]);
  });

  it("year scope picks all months of the year and the comparison year", () => {
    const scope = recapScope({ ...baseFilter, month: null });
    expect(selectCurrent(rows, scope).map((r) => r.rnSold)).toEqual([1, 2]);
    expect(selectComparison(rows, scope).map((r) => r.rnSold)).toEqual([3]);
  });

  it("all scope selects every row and has no comparison", () => {
    expect(selectCurrent(rows, { kind: "all" })).toHaveLength(3);
    expect(selectComparison(rows, { kind: "all" })).toEqual([]);
  });
});
