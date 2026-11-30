import { prisma } from "@/lib/prisma";

export interface QrAnalytics {
  total: number;
  real: number; // non-bot
  bots: number;
  last7: number; // real scans in the last 7 days
  series: { date: string; count: number }[]; // last 30 days, real, daily (UTC)
  byDay: { date: string; count: number }[]; // every day with real scans, newest first (UTC)
  devices: { label: string; count: number }[];
  countries: { code: string; count: number }[];
  referrers: { host: string; count: number }[];
  recent: {
    scannedAt: Date;
    deviceType: string | null;
    os: string | null;
    browser: string | null;
    country: string | null;
    referrer: string | null;
    isBot: boolean;
  }[];
}

const DAY_MS = 86_400_000;

/** Aggregate scan analytics for one QR code. Bot scans are excluded from every
 *  figure except `total`/`bots`, so the headline numbers reflect real people. */
export async function getQrAnalytics(qrCodeId: string): Promise<QrAnalytics> {
  const now = new Date();
  // UTC midnight today, then 29 days back (30-day inclusive window).
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const start30 = new Date(todayUtc - 29 * DAY_MS);
  const start7 = new Date(now.getTime() - 7 * DAY_MS);
  const start365 = new Date(todayUtc - 364 * DAY_MS); // window for the date-by-date table

  const [total, bots, last7, recent, deviceGroups, countryGroups, referrerGroups, seriesScans] =
    await Promise.all([
      prisma.qrScan.count({ where: { qrCodeId } }),
      prisma.qrScan.count({ where: { qrCodeId, isBot: true } }),
      prisma.qrScan.count({ where: { qrCodeId, isBot: false, scannedAt: { gte: start7 } } }),
      prisma.qrScan.findMany({
        where: { qrCodeId },
        orderBy: { scannedAt: "desc" },
        take: 50,
        select: {
          scannedAt: true,
          deviceType: true,
          os: true,
          browser: true,
          country: true,
          referrer: true,
          isBot: true,
        },
      }),
      prisma.qrScan.groupBy({
        by: ["deviceType"],
        where: { qrCodeId, isBot: false },
        _count: { _all: true },
      }),
      prisma.qrScan.groupBy({
        by: ["country"],
        where: { qrCodeId, isBot: false, country: { not: null } },
        _count: { _all: true },
      }),
      prisma.qrScan.groupBy({
        by: ["referrer"],
        where: { qrCodeId, isBot: false, referrer: { not: null } },
        _count: { _all: true },
      }),
      prisma.qrScan.findMany({
        where: { qrCodeId, isBot: false, scannedAt: { gte: start365 } },
        select: { scannedAt: true },
      }),
    ]);

  // 30 daily buckets (UTC), gaps filled with 0.
  const buckets = new Map<string, number>();
  for (let i = 0; i < 30; i++) {
    buckets.set(new Date(start30.getTime() + i * DAY_MS).toISOString().slice(0, 10), 0);
  }
  for (const s of seriesScans) {
    const key = s.scannedAt.toISOString().slice(0, 10);
    const cur = buckets.get(key);
    if (cur !== undefined) buckets.set(key, cur + 1);
  }
  const series = [...buckets.entries()].map(([date, count]) => ({ date, count }));

  // Every day that had a real scan, newest first — the date-by-date records.
  const dayCounts = new Map<string, number>();
  for (const s of seriesScans) {
    const key = s.scannedAt.toISOString().slice(0, 10);
    dayCounts.set(key, (dayCounts.get(key) ?? 0) + 1);
  }
  const byDay = [...dayCounts.entries()]
    .map(([date, count]) => ({ date, count }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));

  const devices = deviceGroups
    .map((g) => ({ label: g.deviceType ?? "desktop", count: g._count._all }))
    .sort((a, b) => b.count - a.count);

  const countries = countryGroups
    .map((g) => ({ code: g.country ?? "", count: g._count._all }))
    .filter((c) => c.code)
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  const referrers = referrerGroups
    .map((g) => ({ host: g.referrer ?? "", count: g._count._all }))
    .filter((r) => r.host)
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  return { total, real: total - bots, bots, last7, series, byDay, devices, countries, referrers, recent };
}
