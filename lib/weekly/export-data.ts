import { unstable_noStore as noStore } from "next/cache";

import { prisma } from "@/lib/prisma";
import { getAnnualActuals } from "@/lib/weekly/annual-actual";
import { getAnnualBudget } from "@/lib/weekly/annual-budget";
import { getAnnualLastYear } from "@/lib/weekly/annual-lastyear";
import {
  channelYtd,
  growth,
  growthPercent,
  headlineMonth,
  monthlyTotals,
  productionTotals,
  rate,
  sharePercent,
  type MonthlyTotals,
  type ProductionTotals,
} from "@/lib/weekly/calculations";
import { getWeeklyAds, type WeeklyAdsData } from "@/lib/weekly/ads-data";
import { ACTION_PLAN_CATEGORIES, OVERVIEW_BLOCKS } from "@/lib/weekly/editor-data";
import { weekLabel } from "@/lib/weekly/week";

/**
 * One aggregated, render-neutral view model for a weekly report, shared by
 * every export format (PDF print route, Excel, Word). Raw numbers are kept as
 * `number | null` so Excel can write real numeric cells; each generator formats
 * as it needs. Derived figures (ARR, shares, YTD, growth) come from the pure
 * weekly calculation helpers — nothing is persisted.
 */

const MONTHS_SHORT = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

/** Position of an Action Plan category in the fixed order (unknown/blank last). */
const actionPlanCategoryRank = (c: string | null): number => {
  const i = c ? (ACTION_PLAN_CATEGORIES as readonly string[]).indexOf(c) : -1;
  return i === -1 ? ACTION_PLAN_CATEGORIES.length : i;
};

const dec = (v: { toNumber(): number } | null): number | null =>
  v === null ? null : v.toNumber();

export interface WeeklyMonthlyRow {
  month: number;
  monthLabel: string;
  rnSold: number | null;
  occActual: number | null;
  occBudget: number | null;
  occLy: number | null;
  arrActual: number | null;
  arrBudget: number | null;
  arrLy: number | null;
  revActual: number | null;
  revBudget: number | null;
  revLy: number | null;
}

export interface WeeklyProductionRow {
  label: string;
  group: string | null;
  rnSold: number | null;
  grossRevenue: number | null;
  arr: number | null;
  share: number | null;
}

export interface WeeklyChannelRow {
  year: number;
  source: string;
  months: number[];
  ytd: number;
  share: number | null;
}

export interface WeeklySocialRow {
  platform: string;
  metric: string;
  lastWeek: number | null;
  thisWeek: number | null;
  growth: number | null;
  growthPct: number | null;
}

export interface WeeklyChannelYearBlock {
  year: number;
  rows: WeeklyChannelRow[];
  ytdTotal: number;
}

export interface WeeklyOwnerRepeaterRow {
  label: string;
  roomNights: number | null;
  revenue: number | null;
  adr: number | null;
}

export interface WeeklyOwnerMixRow {
  label: string;
  rnSold: number | null;
  grossRevenue: number | null;
  arr: number | null;
  share: number | null;
}

export interface WeeklyScreenshotExport {
  id: string;
  category: string;
  blockKey: string | null;
  title: string | null;
  imageUrl: string;
  imageKey: string;
  summary: string | null;
}

export interface WeeklyExportData {
  property: { code: string; name: string; area: string };
  week: {
    id: string;
    label: string;
    status: string;
    startDate: string;
    endDate: string;
    year: number;
    weekNumber: number;
  };
  headlineMonthLabel: string | null;
  overview: { key: string; heading: string; body: string | null; aiDraft: boolean }[];
  monthly: { rows: WeeklyMonthlyRow[]; totals: MonthlyTotals };
  segments: { rows: WeeklyProductionRow[]; totals: ProductionTotals };
  repeaterGuests: { rows: WeeklyProductionRow[]; totals: ProductionTotals };
  stayedSegments: { rows: WeeklyProductionRow[]; totals: ProductionTotals };
  rateCodes: { rows: WeeklyProductionRow[]; totals: ProductionTotals };
  channels: { rows: WeeklyChannelRow[]; ytdTotal: number };
  channelsByYear: WeeklyChannelYearBlock[];
  owner: {
    repeaters: WeeklyOwnerRepeaterRow[];
    repeaterTotals: { roomNights: number; revenue: number; adr: number | null };
    channelMix: WeeklyOwnerMixRow[];
    channelMixTotals: { rnSold: number; revenue: number; arr: number | null };
  };
  social: WeeklySocialRow[];
  socialNarrative: { highlights: string | null; strength: string | null; weakness: string | null };
  metricoolSync: {
    syncedAt: string;
    blogId: string;
    brandLabel: string | null;
    thisWeek: { from: string; to: string };
    lastWeek: { from: string; to: string };
  } | null;
  graphicDesign: { task: string; status: string | null }[];
  smActivities: {
    id: string;
    title: string;
    rows: { dateLabel: string | null; title: string | null; notes: string | null }[];
  }[];
  screenshots: WeeklyScreenshotExport[];
  ads: WeeklyAdsData;
  departments: {
    sales: { dateLabel: string | null; title: string | null; notes: string | null }[];
    ecommerce: { dateLabel: string | null; title: string | null; notes: string | null }[];
    trainings: {
      dateLabel: string | null;
      topic: string;
      duration: string | null;
      trainer: string | null;
      participants: string | null;
    }[];
    actionPlans: {
      category: string | null;
      plan: string;
      startLabel: string | null;
      deadlineLabel: string | null;
      remark: string | null;
    }[];
  };
}

/** Assemble the full export view model for one property + week, or null. */
export async function getWeeklyExportData(
  propertyCode: string,
  week: string,
): Promise<WeeklyExportData | null> {
  noStore();
  const property = await prisma.property.findUnique({
    where: { code: propertyCode },
    select: { code: true, name: true, area: true },
  });
  if (!property) return null;

  const report = await prisma.weeklyReport.findFirst({
    where: { property: { code: propertyCode }, endDate: new Date(`${week}T00:00:00.000Z`) },
    include: {
      overviewBlocks: true,
      segmentProductions: { orderBy: { sortOrder: "asc" } },
      repeaterProductions: { orderBy: { sortOrder: "asc" } },
      stayedSegmentProductions: { orderBy: { sortOrder: "asc" } },
      rateCodeProductions: { orderBy: { sortOrder: "asc" } },
      channelRns: { orderBy: { sortOrder: "asc" } },
      socialMetrics: { orderBy: { sortOrder: "asc" } },
      activities: { orderBy: { sortOrder: "asc" } },
      trainings: { orderBy: { sortOrder: "asc" } },
      actionPlans: { orderBy: { sortOrder: "asc" } },
      ownerRepeaters: { orderBy: { sortOrder: "asc" } },
      ownerChannelMix: { orderBy: { sortOrder: "asc" } },
      screenshots: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
    },
  });
  if (!report) return null;

  // ── Overview (all 7 blocks in report order) ─────────────────────────────────
  const byKey = new Map(report.overviewBlocks.map((b) => [b.key, b]));
  const overview = OVERVIEW_BLOCKS.map((def) => {
    const existing = byKey.get(def.key);
    return {
      key: def.key,
      heading: def.heading,
      body: existing?.body ?? null,
      aiDraft: existing?.aiDraft ?? false,
    };
  });

  // ── Section B: monthly Actual / Budget / Last Year ──────────────────────────
  // Actuals, Budget and Last Year are ALL FIXED annual references now (shared
  // across every week of the year): actuals from WeeklyActual, budget from
  // WeeklyBudget, last year from WeeklyLastYear — none stored per week.
  const [annualActuals, annualBudget, annualLastYear] = await Promise.all([
    getAnnualActuals(report.propertyId, report.year),
    getAnnualBudget(report.propertyId, report.year),
    getAnnualLastYear(report.propertyId, report.year),
  ]);
  const monthlyRows: WeeklyMonthlyRow[] = [...annualActuals.values()].map((m) => {
    const b = annualBudget.get(m.month);
    const ly = annualLastYear.get(m.month);
    return {
      month: m.month,
      monthLabel: MONTHS_SHORT[m.month - 1] ?? String(m.month),
      rnSold: m.rnSold,
      occActual: dec(m.occActual),
      occBudget: b?.occFraction ?? null,
      occLy: ly?.occFraction ?? null,
      arrActual: dec(m.arrActual),
      arrBudget: b?.arr ?? null,
      arrLy: ly?.arr ?? null,
      revActual: dec(m.revActual),
      revBudget: b?.revenue ?? null,
      revLy: ly?.revenue ?? null,
    };
  });
  const monthlyTotalsRow = monthlyTotals(
    monthlyRows.map((r) => ({
      rnSold: r.rnSold,
      revActual: r.revActual,
      revBudget: r.revBudget,
      revLy: r.revLy,
    })),
  );

  const endMonth = report.endDate.getUTCMonth() + 1;
  const chosen = headlineMonth(
    endMonth,
    monthlyRows.map((m) => ({
      month: m.month,
      hasFigures: m.revActual !== null || m.occActual !== null,
    })),
  );
  const headlineMonthLabel = chosen ? (MONTHS_SHORT[chosen - 1] ?? null) : null;

  // ── Section C: agent / source production ────────────────────────────────────
  // A tentative booking — a source with room nights but ZERO revenue (and so
  // zero ARR) — is left off the report: it isn't confirmed business yet. Totals
  // and % share are computed over the confirmed sources only.
  const confirmedSegments = report.segmentProductions.filter((s) => (dec(s.grossRevenue) ?? 0) > 0);
  const segTotals = productionTotals(
    confirmedSegments.map((s) => ({ rnSold: s.rnSold, grossRevenue: dec(s.grossRevenue) })),
  );
  const segmentRows: WeeklyProductionRow[] = confirmedSegments.map((s) => {
    const revenue = dec(s.grossRevenue);
    return {
      label: s.label,
      group: s.segmentGroup,
      rnSold: s.rnSold,
      grossRevenue: revenue,
      arr: rate(revenue, s.rnSold),
      share: sharePercent(revenue, segTotals.revenue),
    };
  });

  // ── Section C sub-sections: Repeater Guest + Stayed Guest per Segment ────────
  // Same tentative-booking rule as Agent Production: a row with room nights but
  // zero revenue is left off the report; totals/shares cover confirmed rows only.
  const buildProduction = (
    src: { label: string; rnSold: number | null; grossRevenue: { toNumber(): number } | null }[],
  ): { rows: WeeklyProductionRow[]; totals: ProductionTotals } => {
    const confirmed = src.filter((r) => (dec(r.grossRevenue) ?? 0) > 0);
    const totals = productionTotals(
      confirmed.map((r) => ({ rnSold: r.rnSold, grossRevenue: dec(r.grossRevenue) })),
    );
    const rows: WeeklyProductionRow[] = confirmed.map((r) => {
      const revenue = dec(r.grossRevenue);
      return {
        label: r.label,
        group: null,
        rnSold: r.rnSold,
        grossRevenue: revenue,
        arr: rate(revenue, r.rnSold),
        share: sharePercent(revenue, totals.revenue),
      };
    });
    return { rows, totals };
  };
  const repeaterGuests = buildProduction(report.repeaterProductions);
  const stayedSegments = buildProduction(report.stayedSegmentProductions);

  // ── Section D: rate code / promotion production ─────────────────────────────
  const rcTotals = productionTotals(
    report.rateCodeProductions.map((r) => ({ rnSold: r.rnSold, grossRevenue: dec(r.grossRevenue) })),
  );
  const rateCodeRows: WeeklyProductionRow[] = report.rateCodeProductions.map((r) => {
    const revenue = dec(r.grossRevenue);
    return {
      label: r.label,
      group: null,
      rnSold: r.rnSold,
      grossRevenue: revenue,
      arr: rate(revenue, r.rnSold),
      share: sharePercent(revenue, rcTotals.revenue),
    };
  });

  // ── Sections E/F: channel room nights, current year ─────────────────────────
  const channelSource = report.channelRns
    .filter((c) => c.year === report.year)
    .map((c) => {
      const months = [
        c.jan, c.feb, c.mar, c.apr, c.may, c.jun,
        c.jul, c.aug, c.sep, c.oct, c.nov, c.dec,
      ];
      return { year: c.year, source: c.sourceLabel, months, ytd: channelYtd(months) };
    });
  const channelYtdTotal = channelSource.reduce((s, c) => s + c.ytd, 0);
  const channelRows: WeeklyChannelRow[] = channelSource.map((c) => ({
    ...c,
    share: sharePercent(c.ytd, channelYtdTotal),
  }));

  // All years, grouped into per-year blocks (for the styled Excel export).
  const channelYears = Array.from(new Set(report.channelRns.map((c) => c.year))).sort((a, b) => a - b);
  const channelsByYear: WeeklyChannelYearBlock[] = channelYears.map((year) => {
    const src = report.channelRns
      .filter((c) => c.year === year)
      .map((c) => {
        const months = [
          c.jan, c.feb, c.mar, c.apr, c.may, c.jun,
          c.jul, c.aug, c.sep, c.oct, c.nov, c.dec,
        ];
        return { year, source: c.sourceLabel, months, ytd: channelYtd(months) };
      });
    const ytdTotal = src.reduce((s, c) => s + c.ytd, 0);
    return { year, ytdTotal, rows: src.map((c) => ({ ...c, share: sharePercent(c.ytd, ytdTotal) })) };
  });

  // ── Owner Overview: repeater-guest months + channel mix ─────────────────────
  const repeaters: WeeklyOwnerRepeaterRow[] = report.ownerRepeaters.map((o) => {
    const revenue = dec(o.revenue);
    return { label: o.label, roomNights: o.roomNights, revenue, adr: rate(revenue, o.roomNights) };
  });
  const repRn = repeaters.reduce((s, r) => s + (r.roomNights ?? 0), 0);
  const repRev = repeaters.reduce((s, r) => s + (r.revenue ?? 0), 0);
  const mixRev = report.ownerChannelMix.reduce((s, o) => s + (dec(o.grossRevenue) ?? 0), 0);
  const channelMix: WeeklyOwnerMixRow[] = report.ownerChannelMix.map((o) => {
    const revenue = dec(o.grossRevenue);
    return {
      label: o.label,
      rnSold: o.rnSold,
      grossRevenue: revenue,
      arr: rate(revenue, o.rnSold),
      share: sharePercent(revenue, mixRev),
    };
  });
  const mixRn = channelMix.reduce((s, r) => s + (r.rnSold ?? 0), 0);
  const owner = {
    repeaters,
    repeaterTotals: { roomNights: repRn, revenue: repRev, adr: rate(repRev, repRn) },
    channelMix,
    channelMixTotals: { rnSold: mixRn, revenue: mixRev, arr: rate(mixRev, mixRn) },
  };

  // ── Section H: social media ─────────────────────────────────────────────────
  const social: WeeklySocialRow[] = report.socialMetrics.map((m) => ({
    platform: m.platform,
    metric: m.metricKey,
    lastWeek: m.lastWeek,
    thisWeek: m.thisWeek,
    growth: growth(m.lastWeek, m.thisWeek),
    growthPct: growthPercent(m.lastWeek, m.thisWeek),
  }));

  // ── Department inputs (G/G2/I/J) ────────────────────────────────────────────
  const activities = (dept: string) =>
    report.activities
      .filter((a) => a.department === dept)
      .map((a) => ({ dateLabel: a.dateLabel, title: a.title, notes: a.notes }));

  // ── Section H extras: summary narrative, graphic design, SM activity logs ────
  const blockBody = (key: string) => report.overviewBlocks.find((b) => b.key === key)?.body ?? null;
  const socialNarrative = {
    highlights: blockBody("sm_highlights"),
    strength: blockBody("sm_strength"),
    weakness: blockBody("sm_weakness"),
  };
  const graphicDesign = report.activities
    .filter((a) => a.department === "graphic_design")
    .map((a) => ({ task: a.title ?? "", status: a.notes }));
  const smActivities = [
    { id: "sm_marketing", title: "Social Media & Marketing Activity", rows: activities("sm_marketing") },
    { id: "marketing", title: "Marketing Activity", rows: activities("marketing") },
    { id: "marketing_outsider", title: "Marketing Outsider", rows: activities("marketing_outsider") },
    { id: "digital_marketing", title: "Digital Marketing Outsider", rows: activities("digital_marketing") },
  ].filter((s) => s.rows.length > 0);

  // Metricool sync provenance (for the Excel source note), if this week was synced.
  const syncRow = await prisma.weeklySetting.findFirst({
    where: { propertyId: report.propertyId, group: "metricool", key: `sync_${week}` },
    select: { value: true },
  });
  let metricoolSync: WeeklyExportData["metricoolSync"] = null;
  if (syncRow?.value && typeof syncRow.value === "object") {
    const v = syncRow.value as Record<string, unknown>;
    const w = v.window as { thisWeek?: { from?: string; to?: string }; lastWeek?: { from?: string; to?: string } } | undefined;
    if (typeof v.syncedAt === "string" && typeof v.blogId === "string" && w?.thisWeek && w?.lastWeek) {
      metricoolSync = {
        syncedAt: v.syncedAt,
        blogId: v.blogId,
        brandLabel: typeof v.brandLabel === "string" ? v.brandLabel : null,
        thisWeek: { from: String(w.thisWeek.from ?? ""), to: String(w.thisWeek.to ?? "") },
        lastWeek: { from: String(w.lastWeek.from ?? ""), to: String(w.lastWeek.to ?? "") },
      };
    }
  }

  const ads = await getWeeklyAds(propertyCode, week);

  // ROAS is integration-fed (no manual entry): if its narrative is empty, build
  // one from the Digital Ads summary so Word/Excel still carry the ROAS story.
  const roasText =
    ads.summary && ads.hasData
      ? [ads.summary.headline, ...ads.summary.highlights.map((h) => `• ${h}`)].join("\n")
      : null;
  const overviewOut = overview.map((b) =>
    b.key === "roas" && (!b.body || !b.body.trim()) && roasText ? { ...b, body: roasText } : b,
  );

  return {
    property,
    week: {
      id: week,
      label: report.label ?? weekLabel(week),
      status: report.status,
      startDate: report.startDate.toISOString().slice(0, 10),
      endDate: report.endDate.toISOString().slice(0, 10),
      year: report.year,
      weekNumber: report.weekNumber,
    },
    headlineMonthLabel,
    overview: overviewOut,
    monthly: { rows: monthlyRows, totals: monthlyTotalsRow },
    segments: { rows: segmentRows, totals: segTotals },
    repeaterGuests,
    stayedSegments,
    rateCodes: { rows: rateCodeRows, totals: rcTotals },
    channels: { rows: channelRows, ytdTotal: channelYtdTotal },
    channelsByYear,
    owner,
    social,
    socialNarrative,
    metricoolSync,
    graphicDesign,
    smActivities,
    screenshots: report.screenshots.map((s) => ({
      id: s.id,
      category: s.category,
      blockKey: s.blockKey,
      title: s.title,
      imageUrl: s.imageUrl,
      imageKey: s.imageKey,
      summary: s.summary,
    })),
    ads,
    departments: {
      sales: activities("sales"),
      ecommerce: activities("ecommerce"),
      trainings: report.trainings.map((t) => ({
        dateLabel: t.dateLabel,
        topic: t.topic,
        duration: t.duration,
        trainer: t.trainer,
        participants: t.participants,
      })),
      // Group by the fixed department order (unknown/blank categories last);
      // Array.sort is stable, so entry order (sortOrder) is kept within a group.
      actionPlans: [...report.actionPlans]
        .sort((a, b) => {
          // Fixed categories in report order first; same-rank rows (legacy /
          // uncategorized all rank last) grouped by category name so they stay
          // contiguous and deterministic. Ties (same category) keep DB order
          // (sortOrder) via the stable sort.
          const r = actionPlanCategoryRank(a.category) - actionPlanCategoryRank(b.category);
          return r !== 0 ? r : (a.category ?? "").localeCompare(b.category ?? "");
        })
        .map((a) => ({
          category: a.category,
          plan: a.plan,
          startLabel: a.startLabel,
          deadlineLabel: a.deadlineLabel,
          remark: a.remark,
        })),
    },
  };
}
