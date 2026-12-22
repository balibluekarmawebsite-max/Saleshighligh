/**
 * Marketing Calendar — DB read layer + date converters. Server-only (imports
 * Prisma). Events are stored on a @db.Date column; we convert to/from plain
 * "YYYY-MM-DD" strings at the boundary so the UI never touches Date objects.
 */

import { prisma } from "@/lib/prisma";
import type { MarketingEventRow } from "@/lib/marketing-os/calendar";

/** "YYYY-MM-DD" (UTC) of a @db.Date value. */
export function dateToYmd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** A @db.Date value (UTC midnight) for a "YYYY-MM-DD" string. */
export function ymdToDate(ymd: string): Date {
  return new Date(`${ymd}T00:00:00.000Z`);
}

function toRow(e: {
  id: string;
  date: Date;
  endDate: Date | null;
  type: MarketingEventRow["type"];
  title: string;
  unit: string | null;
  notes: string | null;
}): MarketingEventRow {
  return {
    id: e.id,
    date: dateToYmd(e.date),
    endDate: e.endDate ? dateToYmd(e.endDate) : null,
    type: e.type,
    title: e.title,
    unit: e.unit,
    notes: e.notes,
  };
}

/** Every event in a "YYYY-MM" month, ordered by day. */
export async function listEventsInMonth(
  ym: string,
): Promise<MarketingEventRow[]> {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return [];
  const start = new Date(Date.UTC(y, m - 1, 1));
  const end = new Date(Date.UTC(y, m, 1));
  // Overlap, not just "starts this month": include any event that starts before
  // next month AND ends on/after this month's first day, so a multi-day event
  // that began in an earlier month still appears on the days it covers here.
  const rows = await prisma.marketingEvent.findMany({
    where: {
      date: { lt: end },
      OR: [{ endDate: { gte: start } }, { endDate: null, date: { gte: start } }],
    },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
  });
  return rows.map(toRow);
}
