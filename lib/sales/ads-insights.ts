import type { AdsSummary } from "@/lib/dashboard-data";

/**
 * Auto-insight summary for the Digital Ads block. Pure + typed so it unit-tests
 * cleanly. Deliberately built from the RELIABLE figures — total spend, blended
 * ROAS, the spend split, and CTR/CPC efficiency — not per-platform tracked
 * revenue, whose attribution is lopsided and not comparable across platforms.
 */

export interface AdsInsight {
  totalSpend: number;
  trackedRevenue: number;
  roasPct: number | null;
  roasRatio: number | null;
  /** roas ≥ 100% (break-even); null when there is no tracked revenue to judge. */
  profitable: boolean | null;
  totalClicks: number;
  totalConversions: number | null;
  platformCount: number;
  topSpend: { platform: string; spend: number; sharePct: number } | null;
  bestCtr: { platform: string; ctr: number } | null;
  cheapestCpc: { platform: string; cpc: number } | null;
}

export function summarizeAds(
  ads: AdsSummary | null | undefined,
): AdsInsight | null {
  if (!ads || ads.totalSpend <= 0 || ads.platforms.length === 0) return null;

  const total = ads.totalSpend;

  let topSpend: AdsInsight["topSpend"] = null;
  let bestCtr: AdsInsight["bestCtr"] = null;
  let cheapestCpc: AdsInsight["cheapestCpc"] = null;

  for (const p of ads.platforms) {
    if (!topSpend || p.spend > topSpend.spend) {
      topSpend = {
        platform: p.platform,
        spend: p.spend,
        sharePct: total > 0 ? (p.spend / total) * 100 : 0,
      };
    }
    if (p.ctr != null && p.ctr > 0 && (!bestCtr || p.ctr > bestCtr.ctr)) {
      bestCtr = { platform: p.platform, ctr: p.ctr };
    }
    if (
      p.cpc != null &&
      p.cpc > 0 &&
      (!cheapestCpc || p.cpc < cheapestCpc.cpc)
    ) {
      cheapestCpc = { platform: p.platform, cpc: p.cpc };
    }
  }

  return {
    totalSpend: ads.totalSpend,
    trackedRevenue: ads.trackedRevenue,
    roasPct: ads.roasPct,
    roasRatio: ads.roasRatio,
    profitable: ads.roasPct != null ? ads.roasPct >= 100 : null,
    totalClicks: ads.totalClicks,
    totalConversions: ads.totalConversions,
    platformCount: ads.platforms.length,
    topSpend,
    bestCtr,
    cheapestCpc,
  };
}
