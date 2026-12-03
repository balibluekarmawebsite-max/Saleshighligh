import { describe, expect, it } from "vitest";

import {
  normalizeMonthlyRankings,
  normalizeRankingPlatform,
  normalizeRankings,
  toPeriodKey,
} from "@/lib/sales/ota-ranking-logic";

describe("normalizeRankingPlatform", () => {
  it("maps common spellings to the enum", () => {
    expect(normalizeRankingPlatform("Booking.com")).toBe("BOOKING");
    expect(normalizeRankingPlatform("booking")).toBe("BOOKING");
    expect(normalizeRankingPlatform("Expedia")).toBe("EXPEDIA");
    expect(normalizeRankingPlatform("Trip Advisor")).toBe("TRIPADVISOR");
    expect(normalizeRankingPlatform("tripadvisor")).toBe("TRIPADVISOR");
    expect(normalizeRankingPlatform("agoda")).toBeNull();
  });
});

describe("normalizeRankings", () => {
  it("resolves platform, parses rank/total/rating, orders deterministically", () => {
    const r = normalizeRankings([
      { platform: "Tripadvisor", rank: "#3", total: "48", rating: "4.5" },
      { platform: "Booking.com", rank: 5, totalInMarket: "1,200", rating: 9.1 },
    ]);
    expect(r.rows.map((x) => x.platform)).toEqual(["BOOKING", "TRIPADVISOR"]);
    expect(r.rows[0]).toEqual({
      platform: "BOOKING",
      rank: 5,
      totalInMarket: 1200,
      rating: 9.1,
    });
    expect(r.rows[1]).toEqual({
      platform: "TRIPADVISOR",
      rank: 3,
      totalInMarket: 48,
      rating: 4.5,
    });
  });

  it("skips rows with an unknown platform or a non-positive rank, and reports skipped", () => {
    const r = normalizeRankings([
      { platform: "Agoda", rank: 2 },
      { platform: "Expedia", rank: 0 },
      { platform: "Booking", rank: 7 },
    ]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]!.platform).toBe("BOOKING");
    expect(r.skipped).toBe(2);
  });

  it("keeps the last row per platform (a correction wins) and nulls bad totals/ratings", () => {
    const r = normalizeRankings([
      { platform: "Booking", rank: 9, total: 0, rating: 99 },
      { platform: "Booking", rank: 4, total: -1, rating: 0 },
    ]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toEqual({
      platform: "BOOKING",
      rank: 4,
      totalInMarket: null,
      rating: null,
    });
  });

  it("parses Indonesian-locale strings and allows a perfect 10 rating", () => {
    const r = normalizeRankings([
      { platform: "Booking", rank: "#5", total: "1.248", rating: "9,1" }, // dot thousands, comma decimal
      { platform: "Expedia", rank: "3", total: "1,024", rating: "10" }, // comma thousands, perfect score
    ]);
    expect(r.rows[0]).toEqual({
      platform: "BOOKING",
      rank: 5,
      totalInMarket: 1248,
      rating: 9.1,
    });
    expect(r.rows[1]).toEqual({
      platform: "EXPEDIA",
      rank: 3,
      totalInMarket: 1024,
      rating: 10,
    });
  });

  it("skips null/primitive rows without crashing", () => {
    const r = normalizeRankings([
      null as never,
      "x" as never,
      { platform: "Booking", rank: 2 },
    ]);
    expect(r.rows).toHaveLength(1);
    expect(r.skipped).toBe(2);
  });
});

describe("toPeriodKey", () => {
  it("accepts YYYY-MM, YYYY/M and pads the month", () => {
    expect(toPeriodKey("2026-11")).toBe("2026-11");
    expect(toPeriodKey("2026-1")).toBe("2026-01");
    expect(toPeriodKey("2025/10")).toBe("2025-10");
  });
  it("rejects impossible or malformed months", () => {
    expect(toPeriodKey("2026-13")).toBeNull();
    expect(toPeriodKey("2026-00")).toBeNull();
    expect(toPeriodKey("Nov 2026")).toBeNull();
    expect(toPeriodKey("")).toBeNull();
    expect(toPeriodKey(null)).toBeNull();
  });
});

describe("normalizeMonthlyRankings", () => {
  it("reads a multi-month matrix into one row per (platform, period), sorted", () => {
    const r = normalizeMonthlyRankings([
      { platform: "Booking.com", period: "2025-10", rank: 24 },
      { platform: "Booking.com", period: "2025-11", rank: 23 },
      { platform: "Expedia", period: "2025-10", rank: 49 },
      { platform: "Tripadvisor", period: "2025-10", rank: 3, rating: "4.5" },
    ]);
    expect(r.rows).toHaveLength(4);
    expect(r.months).toEqual(["2025-10", "2025-11"]);
    // 2025-10 group ordered BOOKING, EXPEDIA, TRIPADVISOR, then 2025-11.
    expect(r.rows.map((x) => `${x.platform}:${x.period}`)).toEqual([
      "BOOKING:2025-10",
      "EXPEDIA:2025-10",
      "TRIPADVISOR:2025-10",
      "BOOKING:2025-11",
    ]);
    expect(r.rows[0]).toEqual({
      platform: "BOOKING",
      period: "2025-10",
      rank: 24,
      totalInMarket: null,
      rating: null,
    });
    expect(r.rows[2]!.rating).toBe(4.5);
  });

  it("skips rows with a bad month, unknown platform or non-positive rank", () => {
    const r = normalizeMonthlyRankings([
      { platform: "Booking", period: "2026-13", rank: 5 }, // bad month
      { platform: "Agoda", period: "2026-01", rank: 2 }, // unknown platform
      { platform: "Expedia", period: "2026-01", rank: 0 }, // non-positive rank
      { platform: "Booking", period: "2026-01", rank: 7 }, // good
    ]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({
      platform: "BOOKING",
      period: "2026-01",
      rank: 7,
    });
    expect(r.skipped).toBe(3);
  });

  it("keeps the last duplicate for the same (platform, period)", () => {
    const r = normalizeMonthlyRankings([
      { platform: "Booking", period: "2026-02", rank: 30 },
      { platform: "Booking", period: "2026-02", rank: 18 }, // correction wins
    ]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]!.rank).toBe(18);
  });
});
