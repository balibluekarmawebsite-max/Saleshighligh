import { describe, expect, it } from "vitest";

import {
  buildDailyRescrapeInput,
  classifyDailyFeed,
  diffNewGaps,
  gapKey,
  inRecoveryWindow,
  isGap,
  isSnapshotStale,
  parseGapKey,
  relativeAge,
} from "@/lib/monitor/health-logic";

describe("classifyDailyFeed", () => {
  it("is ok when the last push is today (WITA)", () => {
    expect(classifyDailyFeed("2026-11-10", "2026-11-10")).toBe("ok");
  });

  it("is ok when a push is dated ahead of today (clock skew / backfill)", () => {
    expect(classifyDailyFeed("2026-11-11", "2026-11-10")).toBe("ok");
  });

  it("is stale when the last push was before today", () => {
    expect(classifyDailyFeed("2026-11-09", "2026-11-10")).toBe("stale");
  });

  it("is missing when nothing has ever pushed", () => {
    expect(classifyDailyFeed(null, "2026-11-10")).toBe("missing");
  });

  it("is pending (not a gap) before the morning cutoff when nothing arrived yet", () => {
    // expectedArrived=false → too early to call a no-show a failure.
    expect(classifyDailyFeed(null, "2026-11-10", false)).toBe("pending");
    expect(classifyDailyFeed("2026-11-09", "2026-11-10", false)).toBe(
      "pending",
    );
  });

  it("is still ok before the cutoff once today's push has landed", () => {
    expect(classifyDailyFeed("2026-11-10", "2026-11-10", false)).toBe("ok");
  });

  it("treats stale and missing as gaps; ok and pending are not", () => {
    expect(isGap(classifyDailyFeed(null, "2026-11-10"))).toBe(true);
    expect(isGap(classifyDailyFeed("2026-11-09", "2026-11-10"))).toBe(true);
    expect(isGap(classifyDailyFeed("2026-11-10", "2026-11-10"))).toBe(false);
    expect(isGap(classifyDailyFeed(null, "2026-11-10", false))).toBe(false);
  });
});

describe("isSnapshotStale", () => {
  it("is false when the newest snapshot is yesterday (data is current)", () => {
    expect(isSnapshotStale("2026-12-07", "2026-12-07")).toBe(false);
  });

  it("is false when the newest snapshot is ahead of yesterday", () => {
    expect(isSnapshotStale("2026-12-08", "2026-12-07")).toBe(false);
  });

  it("is true when the newest snapshot is behind yesterday (frozen data, even if a push arrived)", () => {
    // The Dec-8 symptom: latest snapshot 2026-12-05, yesterday 2026-12-07.
    expect(isSnapshotStale("2026-12-05", "2026-12-07")).toBe(true);
  });

  it("is true when there is no snapshot at all", () => {
    expect(isSnapshotStale(null, "2026-12-07")).toBe(true);
  });

  it("is false before the morning cutoff regardless of the snapshot (mirrors pending)", () => {
    expect(isSnapshotStale("2026-12-05", "2026-12-07", false)).toBe(false);
    expect(isSnapshotStale(null, "2026-12-07", false)).toBe(false);
  });
});

describe("inRecoveryWindow", () => {
  // defaults: push 07:00 (420), start 07:15 (435), end 11:00 (660)
  const START = 7 * 60 + 15;
  const END = 11 * 60;
  it("is false before the recovery start (push not yet overdue)", () => {
    expect(inRecoveryWindow(7 * 60, START, END)).toBe(false); // 07:00
    expect(inRecoveryWindow(7 * 60 + 14, START, END)).toBe(false); // 07:14
  });
  it("is true at the start and through the window", () => {
    expect(inRecoveryWindow(START, START, END)).toBe(true); // 07:15 — first re-pull
    expect(inRecoveryWindow(9 * 60, START, END)).toBe(true); // 09:00
    expect(inRecoveryWindow(END, START, END)).toBe(true); // 11:00 — last re-pull
  });
  it("is false after the window ends (email-only, no more re-pulls)", () => {
    expect(inRecoveryWindow(END + 1, START, END)).toBe(false); // 11:01
    expect(inRecoveryWindow(14 * 60, START, END)).toBe(false); // 14:00
  });
});

describe("gapKey / parseGapKey", () => {
  it("builds a stable upper-cased key and round-trips", () => {
    const k = gapKey("bkds", "occupancy", "2026-11-10");
    expect(k).toBe("BKDS:occupancy:2026-11-10");
    expect(parseGapKey(k)).toEqual({
      property: "BKDS",
      feed: "occupancy",
      date: "2026-11-10",
    });
  });

  it("returns null for a malformed key", () => {
    expect(parseGapKey("nope")).toBeNull();
    expect(parseGapKey("BKDS::2026-11-10")).toBeNull();
  });
});

describe("diffNewGaps", () => {
  it("returns only gaps not present in the prior run", () => {
    const current = [
      "BKDS:occupancy:2026-11-10",
      "BKDU:reservation:2026-11-10",
    ];
    const prior = ["BKDS:occupancy:2026-11-10"];
    expect(diffNewGaps(current, prior)).toEqual([
      "BKDU:reservation:2026-11-10",
    ]);
  });

  it("treats every gap as new when there is no prior run", () => {
    const current = ["BKDS:occupancy:2026-11-10"];
    expect(diffNewGaps(current, [])).toEqual(current);
  });

  it("returns nothing when all current gaps were already open", () => {
    const current = ["BKDS:occupancy:2026-11-10"];
    expect(
      diffNewGaps(current, [
        "BKDS:occupancy:2026-11-10",
        "BKDU:reservation:2026-11-10",
      ]),
    ).toEqual([]);
  });
});

describe("buildDailyRescrapeInput", () => {
  it("makes a whole-pull section-D job (start == end, upper-cased property, feed null)", () => {
    expect(buildDailyRescrapeInput("bkdu", "2026-11-10")).toEqual({
      property: "BKDU",
      section: "D",
      start: "2026-11-10",
      end: "2026-11-10",
      feed: null,
    });
  });

  it("scopes to a single feed when given", () => {
    expect(buildDailyRescrapeInput("bkdu", "2026-11-10", "departure")).toEqual({
      property: "BKDU",
      section: "D",
      start: "2026-11-10",
      end: "2026-11-10",
      feed: "departure",
    });
  });
});

describe("relativeAge", () => {
  const now = Date.UTC(2026, 10, 10, 12, 0, 0);
  it("labels common ranges", () => {
    expect(relativeAge(null, now)).toBe("never");
    expect(relativeAge(now - 30_000, now)).toBe("just now");
    expect(relativeAge(now - 5 * 60_000, now)).toBe("5m ago");
    expect(relativeAge(now - 3 * 3_600_000, now)).toBe("3h ago");
    expect(relativeAge(now - 2 * 86_400_000, now)).toBe("2d ago");
  });
  it("clamps a future timestamp to just now", () => {
    expect(relativeAge(now + 60_000, now)).toBe("just now");
  });
});
