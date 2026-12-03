import { SectionCard } from "@/components/dashboard/section-card";
import type { AdsSummary } from "@/lib/dashboard-data";
import { formatIDR, formatNumber, formatPercent } from "@/lib/format";
import { summarizeAds } from "@/lib/sales/ads-insights";
import { cn } from "@/lib/utils";

const PLATFORM_LABEL: Record<string, string> = {
  GOOGLE: "Google",
  META: "Meta",
  OPENAI: "OpenAI",
  CORPORATE: "Corporate",
};
const label = (p: string) => PLATFORM_LABEL[p] ?? p;

/**
 * Auto-generated takeaway for the Digital Ads block — a plain-English summary of
 * the month's ad performance built from the reliable figures (spend, blended
 * ROAS, spend split, CTR/CPC efficiency). Renders nothing when there's no spend.
 */
export function AdsSummaryPanel({
  ads,
  title = "Ads Summary",
}: {
  ads: AdsSummary | null;
  title?: string;
}) {
  const s = summarizeAds(ads);
  if (!s) return null;

  const headline =
    s.profitable === null
      ? `Spent ${formatIDR(s.totalSpend)} on paid ads across ${s.platformCount} platform${s.platformCount === 1 ? "" : "s"} this period.`
      : s.profitable
        ? `Paid ads are profitable — ${formatIDR(s.totalSpend)} in spend returned ${formatIDR(s.trackedRevenue)} in tracked revenue.`
        : `Paid ads are below break-even — ${formatIDR(s.totalSpend)} in spend returned ${formatIDR(s.trackedRevenue)} in tracked revenue.`;

  const points: string[] = [];
  if (s.roasRatio != null && s.roasPct != null) {
    points.push(
      `Blended ROAS ${s.roasPct.toFixed(0)}% — every Rp 1 spent returned Rp ${s.roasRatio.toFixed(2)} in tracked revenue.`,
    );
  }
  if (s.topSpend) {
    points.push(
      `${label(s.topSpend.platform)} took the largest share of budget — ${formatIDR(s.topSpend.spend)} (${s.topSpend.sharePct.toFixed(0)}% of total spend).`,
    );
  }
  if (s.bestCtr) {
    points.push(
      `Strongest click-through on ${label(s.bestCtr.platform)} at ${formatPercent(s.bestCtr.ctr)}.`,
    );
  }
  if (s.cheapestCpc) {
    points.push(
      `Lowest cost-per-click on ${label(s.cheapestCpc.platform)} at ${formatIDR(s.cheapestCpc.cpc)}.`,
    );
  }
  points.push(
    `${formatNumber(s.totalClicks)} clicks${s.totalConversions != null ? ` · ${formatNumber(s.totalConversions)} conversions` : ""} this period.`,
  );

  return (
    <SectionCard
      title={title}
      description="Auto-generated from this month's ad performance"
    >
      <p
        className={cn(
          "text-sm font-medium",
          s.profitable === false ? "text-variance-negative" : "text-foreground",
        )}
      >
        {headline}
      </p>
      <ul className="mt-2 space-y-1.5 text-sm text-muted-foreground">
        {points.map((text, i) => (
          <li key={i} className="flex gap-2">
            <span
              className="mt-[7px] inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[hsl(var(--brand-gold))]"
              aria-hidden
            />
            <span>{text}</span>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
