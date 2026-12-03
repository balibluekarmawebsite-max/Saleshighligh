import { describe, expect, it } from "vitest";

import type { AdsSummary } from "@/lib/dashboard-data";
import { summarizeAds } from "@/lib/sales/ads-insights";

function ad(
  partial: Partial<AdsSummary["platforms"][number]>,
): AdsSummary["platforms"][number] {
  return {
    platform: "GOOGLE",
    spend: 0,
    impressions: 0,
    clicks: 0,
    reach: null,
    conversions: null,
    trackedRevenue: 0,
    ctr: null,
    cpc: null,
    ...partial,
  };
}

describe("summarizeAds", () => {
  it("returns null when there is no spend or no platforms", () => {
    expect(summarizeAds(null)).toBeNull();
    expect(
      summarizeAds({
        totalSpend: 0,
        trackedRevenue: 0,
        roasPct: null,
        roasRatio: null,
        totalClicks: 0,
        totalConversions: null,
        platforms: [],
      }),
    ).toBeNull();
  });

  it("flags profitable when blended ROAS is at or above 100%", () => {
    const s = summarizeAds({
      totalSpend: 100,
      trackedRevenue: 250,
      roasPct: 250,
      roasRatio: 2.5,
      totalClicks: 10,
      totalConversions: null,
      platforms: [ad({ platform: "GOOGLE", spend: 100, ctr: 0.02, cpc: 10 })],
    })!;
    expect(s.profitable).toBe(true);
    expect(s.roasRatio).toBe(2.5);
  });

  it("flags below break-even when ROAS is under 100%, and null when revenue is unknown", () => {
    const below = summarizeAds({
      totalSpend: 100,
      trackedRevenue: 40,
      roasPct: 40,
      roasRatio: 0.4,
      totalClicks: 5,
      totalConversions: null,
      platforms: [ad({ spend: 100 })],
    })!;
    expect(below.profitable).toBe(false);

    const unknown = summarizeAds({
      totalSpend: 100,
      trackedRevenue: 0,
      roasPct: null,
      roasRatio: null,
      totalClicks: 5,
      totalConversions: null,
      platforms: [ad({ spend: 100 })],
    })!;
    expect(unknown.profitable).toBeNull();
  });

  it("picks the top-spend platform with its share, best CTR and cheapest CPC", () => {
    const s = summarizeAds({
      totalSpend: 1000,
      trackedRevenue: 1200,
      roasPct: 120,
      roasRatio: 1.2,
      totalClicks: 300,
      totalConversions: 12,
      platforms: [
        ad({ platform: "GOOGLE", spend: 600, ctr: 0.012, cpc: 1200 }),
        ad({ platform: "META", spend: 300, ctr: 0.03, cpc: 900 }),
        ad({ platform: "OPENAI", spend: 100, ctr: 0.016, cpc: 1500 }),
      ],
    })!;
    expect(s.topSpend).toEqual({
      platform: "GOOGLE",
      spend: 600,
      sharePct: 60,
    });
    expect(s.bestCtr?.platform).toBe("META"); // highest CTR
    expect(s.cheapestCpc?.platform).toBe("META"); // lowest CPC
    expect(s.platformCount).toBe(3);
  });

  it("ignores null/zero CTR and CPC when choosing the best/cheapest", () => {
    const s = summarizeAds({
      totalSpend: 200,
      trackedRevenue: 0,
      roasPct: null,
      roasRatio: null,
      totalClicks: 20,
      totalConversions: null,
      platforms: [
        ad({ platform: "GOOGLE", spend: 150, ctr: null, cpc: 0 }),
        ad({ platform: "META", spend: 50, ctr: 0.01, cpc: 500 }),
      ],
    })!;
    expect(s.bestCtr?.platform).toBe("META");
    expect(s.cheapestCpc?.platform).toBe("META");
  });
});
