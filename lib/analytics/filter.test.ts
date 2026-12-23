import { describe, it, expect } from "vitest";

import { monthRange, yearRange } from "./calculations";
import {
  compareCaption,
  customRange,
  filterRangeLabel,
  normalizeIsoDate,
  parseAnalyticsFilter,
  resolveRange,
  type AnalyticsFilter,
} from "./filter";

/** Build a filter with sensible defaults, overriding as needed. */
function filt(p: Partial<AnalyticsFilter> = {}): AnalyticsFilter {
  return { property: "GROUP", year: 2026, month: null, from: null, to: null, compare: "ly", ...p };
}

describe("parseAnalyticsFilter", () => {
  it("defaults an empty query to GROUP / current year / no month / ly", () => {
    const f = parseAnalyticsFilter({});
    expect(f.property).toBe("GROUP");
    expect(f.year).toBe(new Date().getUTCFullYear());
    expect(f.month).toBeNull();
    expect(f.from).toBeNull();
    expect(f.to).toBeNull();
    expect(f.compare).toBe("ly");
  });

  it("reads property, year, month, range and compare", () => {
    const f = parseAnalyticsFilter({
      property: "bkds",
      year: "2025",
      month: "6",
      from: "2025-06-01",
      to: "2025-06-30",
      compare: "prev",
    });
    expect(f).toEqual({
      property: "BKDS",
      year: 2025,
      month: 6,
      from: "2025-06-01",
      to: "2025-06-30",
      compare: "prev",
    });
  });

  it("rejects out-of-range months and malformed dates", () => {
    expect(parseAnalyticsFilter({ month: "0" }).month).toBeNull();
    expect(parseAnalyticsFilter({ month: "13" }).month).toBeNull();
    expect(parseAnalyticsFilter({ month: "x" }).month).toBeNull();
    expect(parseAnalyticsFilter({ from: "2026-13-40" }).from).toBeNull();
    expect(parseAnalyticsFilter({ from: "nope" }).from).toBeNull();
  });

  it("falls back to ly for an unknown compare value", () => {
    expect(parseAnalyticsFilter({ compare: "banana" }).compare).toBe("ly");
  });

  it("keeps year='all'", () => {
    expect(parseAnalyticsFilter({ year: "all" }).year).toBe("all");
  });
});

describe("normalizeIsoDate", () => {
  it("accepts a valid ISO date", () => {
    expect(normalizeIsoDate("2026-06-15")).toBe("2026-06-15");
  });
  it("rejects malformed or impossible dates", () => {
    expect(normalizeIsoDate("2026-6-15")).toBeNull();
    expect(normalizeIsoDate("2026-02-30")).toBeNull();
    expect(normalizeIsoDate(undefined)).toBeNull();
  });
});

describe("customRange", () => {
  it("builds an exclusive-end range from an inclusive from/to", () => {
    const r = customRange(filt({ from: "2026-06-15", to: "2026-06-20" }));
    expect(r).toEqual({
      start: new Date("2026-06-15T00:00:00.000Z"),
      end: new Date("2026-06-21T00:00:00.000Z"),
    });
  });
  it("returns null when to precedes from", () => {
    expect(customRange(filt({ from: "2026-06-20", to: "2026-06-15" }))).toBeNull();
  });
  it("returns null without both endpoints", () => {
    expect(customRange(filt({ from: "2026-06-20", to: null }))).toBeNull();
  });
});

describe("resolveRange", () => {
  it("whole year → year range, prev = prior year (both compare modes)", () => {
    expect(resolveRange(filt({ year: 2026 }), [2026])).toEqual({
      range: yearRange(2026),
      prevRange: yearRange(2025),
    });
    expect(resolveRange(filt({ year: 2026, compare: "prev" }), [2026]).prevRange).toEqual(yearRange(2025));
  });

  it("month, compare=ly → same month prior year", () => {
    expect(resolveRange(filt({ year: 2026, month: 6 }), [2026])).toEqual({
      range: monthRange(2026, 6),
      prevRange: monthRange(2025, 6),
    });
  });

  it("month, compare=prev → previous calendar month", () => {
    expect(resolveRange(filt({ year: 2026, month: 6, compare: "prev" }), [2026]).prevRange).toEqual(
      monthRange(2026, 5),
    );
  });

  it("month=January, compare=prev → December of the prior year", () => {
    expect(resolveRange(filt({ year: 2026, month: 1, compare: "prev" }), [2026]).prevRange).toEqual(
      monthRange(2025, 12),
    );
  });

  it("custom range, compare=ly → same span one year earlier", () => {
    const { prevRange } = resolveRange(filt({ from: "2026-06-15", to: "2026-06-20" }), [2026]);
    expect(prevRange).toEqual({
      start: new Date("2025-06-15T00:00:00.000Z"),
      end: new Date("2025-06-21T00:00:00.000Z"),
    });
  });

  it("custom range, compare=prev → equal-length span immediately before", () => {
    const { range, prevRange } = resolveRange(
      filt({ from: "2026-06-15", to: "2026-06-20", compare: "prev" }),
      [2026],
    );
    // 2026-06-15 .. 2026-06-21 (exclusive) = 6 days.
    expect(range.start).toEqual(new Date("2026-06-15T00:00:00.000Z"));
    expect(prevRange).toEqual({
      start: new Date("2026-06-09T00:00:00.000Z"),
      end: new Date("2026-06-15T00:00:00.000Z"),
    });
  });

  it("year='all' → full data span with no comparison period", () => {
    const { range, prevRange } = resolveRange(filt({ year: "all" }), [2024, 2026]);
    expect(range).toEqual({
      start: new Date(Date.UTC(2024, 0, 1)),
      end: new Date(Date.UTC(2027, 0, 1)),
    });
    expect(prevRange).toBeNull();
  });

  it("custom range overrides year + month", () => {
    const { range } = resolveRange(filt({ year: 2020, month: 3, from: "2026-06-15", to: "2026-06-20" }), [2026]);
    expect(range.start).toEqual(new Date("2026-06-15T00:00:00.000Z"));
  });
});

describe("labels", () => {
  it("filterRangeLabel covers every period shape", () => {
    expect(filterRangeLabel(filt({ year: 2026 }))).toBe("2026");
    expect(filterRangeLabel(filt({ year: 2026, month: 6 }))).toBe("June 2026");
    expect(filterRangeLabel(filt({ year: "all" }))).toBe("All years");
    expect(filterRangeLabel(filt({ from: "2026-06-15", to: "2026-06-20" }))).toBe(
      "15 Jun 2026 → 20 Jun 2026",
    );
  });

  it("compareCaption reflects the basis", () => {
    expect(compareCaption(filt({ compare: "ly" }))).toBe("vs last year");
    expect(compareCaption(filt({ compare: "prev" }))).toBe("vs previous period");
  });
});
