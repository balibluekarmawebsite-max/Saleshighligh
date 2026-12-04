/**
 * Marketing Budget — DB read layer. Server-only (Prisma).
 *
 * Planned budget comes from marketing_budget_plans. ACTUAL ad spend is pulled
 * live from AdsPerformance (the same data the Digital Ads dashboard uses),
 * aggregated by month × platform→channel × businessUnit→budget-unit.
 */

import { prisma } from "@/lib/prisma";
import {
  channelKeyForPlatform,
  unitKeyForBusinessUnit,
  type AdsActual,
  type BudgetPlanRow,
} from "@/lib/marketing-os/budget";

function monthKey(d: Date): string {
  return d.toISOString().slice(0, 7);
}

/** All planned budget lines, month as "YYYY-MM". */
export async function listBudgetPlans(): Promise<BudgetPlanRow[]> {
  const rows = await prisma.marketingBudgetPlan.findMany({
    orderBy: [{ period: "asc" }, { unit: "asc" }, { channel: "asc" }],
  });
  return rows.map((r) => ({
    id: r.id,
    month: monthKey(r.period),
    unit: r.unit,
    channel: r.channel,
    planned: Number(r.planned),
    actual: r.actual === null ? null : Number(r.actual),
  }));
}

/** Ad spend from AdsPerformance, aggregated to budget month/channel/unit keys. */
export async function listAdsActuals(): Promise<AdsActual[]> {
  const rows = await prisma.adsPerformance.findMany({
    select: {
      unit: true,
      platform: true,
      spend: true,
      period: { select: { period: true } },
    },
  });

  const agg = new Map<string, number>();
  for (const r of rows) {
    const channel = channelKeyForPlatform(r.platform);
    const unit = unitKeyForBusinessUnit(r.unit);
    if (!channel || !unit) continue;
    const month = monthKey(r.period.period);
    const k = `${month}|${channel}|${unit}`;
    agg.set(k, (agg.get(k) ?? 0) + Number(r.spend));
  }
  return Array.from(agg.entries()).map(([k, spend]) => {
    const [month, channel, unit] = k.split("|") as [string, string, string];
    return { month, channel, unit, spend };
  });
}

/** Distinct months that have planned budget or ad spend, newest first. */
export function budgetMonths(
  plans: BudgetPlanRow[],
  ads: AdsActual[],
): string[] {
  const set = new Set<string>();
  for (const p of plans) set.add(p.month);
  for (const a of ads) set.add(a.month);
  return Array.from(set).sort((a, b) => b.localeCompare(a));
}
