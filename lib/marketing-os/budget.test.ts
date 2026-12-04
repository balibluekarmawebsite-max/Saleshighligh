import { describe, expect, it } from "vitest";

import {
  buildBudgetView,
  channelKeyForPlatform,
  coerceBudgetDraftList,
  isAdChannel,
  parseBudgetAmount,
  recentMonths,
  resolveChannelKey,
  resolveUnitKey,
  unitKeyForBusinessUnit,
  type AdsActual,
  type BudgetPlanRow,
} from "@/lib/marketing-os/budget";

describe("mappings", () => {
  it("maps ad platforms / business units to budget keys", () => {
    expect(channelKeyForPlatform("META")).toBe("META");
    expect(channelKeyForPlatform("GOOGLE")).toBe("GOOGLE");
    expect(unitKeyForBusinessUnit("HOTEL")).toBe("HOTELS");
    expect(unitKeyForBusinessUnit("SPA")).toBe("SPA");
    expect(isAdChannel("META")).toBe(true);
    expect(isAdChannel("INFLUENCERS")).toBe(false);
  });

  it("recentMonths returns n ascending months ending at endMonth", () => {
    expect(recentMonths("2026-03", 3)).toEqual([
      "2026-01",
      "2026-02",
      "2026-03",
    ]);
    expect(recentMonths("2026-01", 2)).toEqual(["2025-12", "2026-01"]);
  });
});

describe("buildBudgetView", () => {
  const MONTH = "2026-12";
  const TREND = recentMonths(MONTH, 3); // 2026-10, -11, -12

  const plans: BudgetPlanRow[] = [
    {
      month: MONTH,
      unit: "HOTELS",
      channel: "META",
      planned: 90,
      actual: null,
    },
    {
      month: MONTH,
      unit: "HOTELS",
      channel: "INFLUENCERS",
      planned: 40,
      actual: 33,
    },
    {
      month: "2026-11",
      unit: "HOTELS",
      channel: "META",
      planned: 80,
      actual: null,
    },
  ];
  const ads: AdsActual[] = [
    { month: MONTH, channel: "META", unit: "HOTELS", spend: 82 },
    { month: "2026-11", channel: "META", unit: "HOTELS", spend: 70 },
  ];

  it("pulls ad-channel actuals from ads and manual-channel actuals from the plan", () => {
    const v = buildBudgetView(plans, ads, MONTH, TREND);
    const meta = v.lines.find((l) => l.channel === "META")!;
    expect(meta.source).toBe("ads");
    expect(meta.actual).toBe(82); // from ads, not the plan
    expect(meta.planned).toBe(90);

    const infl = v.lines.find((l) => l.channel === "INFLUENCERS")!;
    expect(infl.source).toBe("manual");
    expect(infl.actual).toBe(33); // from the plan's manual actual
  });

  it("totals planned vs actual, remaining and pacing", () => {
    const v = buildBudgetView(plans, ads, MONTH, TREND);
    expect(v.totalPlanned).toBe(130); // 90 + 40
    expect(v.totalActual).toBe(115); // 82 (ads) + 33 (manual)
    expect(v.remaining).toBe(15);
    expect(Math.round(v.pacingPct)).toBe(88); // 115 / 130
    expect(v.adsActual).toBe(82);
  });

  it("rolls up by channel and by unit", () => {
    const v = buildBudgetView(plans, ads, MONTH, TREND);
    expect(v.byChannel.map((g) => g.key)).toEqual(["META", "INFLUENCERS"]);
    expect(v.byUnit[0]).toMatchObject({
      key: "HOTELS",
      planned: 130,
      actual: 115,
    });
  });

  it("flags ad spend that has no planned budget behind it", () => {
    const v = buildBudgetView(
      [],
      [{ month: MONTH, channel: "GOOGLE", unit: "SPA", spend: 10 }],
      MONTH,
      TREND,
    );
    const line = v.lines[0]!;
    expect(line.planned).toBe(0);
    expect(line.actual).toBe(10);
    expect(line.noBudget).toBe(true);
    expect(line.over).toBe(true);
  });

  it("builds a planned-vs-actual trend over the given months", () => {
    const v = buildBudgetView(plans, ads, MONTH, TREND);
    expect(v.trend.map((t) => t.month)).toEqual([
      "2026-10",
      "2026-11",
      "2026-12",
    ]);
    const nov = v.trend.find((t) => t.month === "2026-11")!;
    expect(nov.planned).toBe(80);
    expect(nov.actual).toBe(70); // ads only, no manual that month
    const dec = v.trend.find((t) => t.month === MONTH)!;
    expect(dec.actual).toBe(115);
  });
});

describe("parseBudgetAmount", () => {
  it("handles rupiah, suffixes and separators", () => {
    expect(parseBudgetAmount("Rp 90.0 M")).toBe(90_000_000);
    expect(parseBudgetAmount("45.2 M")).toBe(45_200_000);
    expect(parseBudgetAmount("90,000,000")).toBe(90_000_000);
    expect(parseBudgetAmount("90.000.000")).toBe(90_000_000);
    expect(parseBudgetAmount("90000000")).toBe(90_000_000);
    expect(parseBudgetAmount("1,5 jt")).toBe(1_500_000);
    expect(parseBudgetAmount("2 miliar")).toBe(2_000_000_000);
    expect(parseBudgetAmount(2500)).toBe(2500);
    expect(parseBudgetAmount("")).toBeNull();
    expect(parseBudgetAmount(null)).toBeNull();
  });
});

describe("resolvers + coerce", () => {
  it("maps free-text channels and units to keys", () => {
    expect(resolveChannelKey("Meta Ads")).toBe("META");
    expect(resolveChannelKey("facebook/instagram")).toBe("META");
    expect(resolveChannelKey("Google / YouTube")).toBe("GOOGLE");
    expect(resolveChannelKey("KOL / influencer")).toBe("INFLUENCERS");
    expect(resolveChannelKey("something odd")).toBe("OTHER");
    expect(resolveUnitKey("Hotels")).toBe("HOTELS");
    expect(resolveUnitKey("Restaurant")).toBe("RESTAURANTS");
    expect(resolveUnitKey("")).toBeNull();
  });

  it("coerces a loose array into clean drafts, de-duping unit×channel", () => {
    const drafts = coerceBudgetDraftList([
      {
        channel: "Meta Ads",
        unit: "Hotels",
        planned: "Rp 90 M",
        spent: "82 M",
      },
      { channel: "Influencers", unit: "Spa", budget: "40000000" },
      { channel: "Meta Ads", unit: "Hotels", planned: "95 M" }, // duplicate → wins
      { nonsense: true },
    ]);
    expect(drafts).toHaveLength(2);
    const meta = drafts.find((d) => d.channel === "META")!;
    expect(meta).toMatchObject({ unit: "HOTELS", planned: 95_000_000 });
  });
});
