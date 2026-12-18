/**
 * Annual ACTUALS for Section B (YTD Actual & Forecast).
 *
 * Section B actuals (room nights, occupancy, ARR, revenue) used to live
 * per-week in `WeeklyMonthlyStat`, keyed by the report week. That made a yearly
 * PMS pull land on only the single week it targeted — every other week of the
 * year showed the actual columns blank. They now live in `WeeklyActual`
 * (propertyId + year + month), a FIXED yearly reference exactly like
 * `WeeklyBudget` / `WeeklyLastYear`, so one pull fills every week of the year.
 *
 * Unlike Budget / Last Year, occupancy here is a 0–1 FRACTION in the DB (the
 * same unit the old per-week `WeeklyMonthlyStat.occActual` used), so there is no
 * percent conversion. Reads return the raw Decimal-bearing rows keyed by month,
 * matching the old `WeeklyMonthlyStat` row shape, so existing consumers that
 * call `dec()` / `headlineFigures()` need only swap their source map — not their
 * per-field handling. Every value column is nullable; a stored 0 is kept as 0
 * (an actual can legitimately be 0), while "no data" is simply an absent row.
 */

import type { Prisma } from "@prisma/client";

import { prisma } from "@/lib/prisma";

/** One month of annual actuals — same shape/units as the old per-week stat row. */
export interface AnnualActualMonth {
  month: number;
  rnSold: number | null;
  /** Occupancy as a 0–1 fraction (Decimal), null when unset. */
  occActual: Prisma.Decimal | null;
  arrActual: Prisma.Decimal | null;
  revActual: Prisma.Decimal | null;
}

/** Input for one month of annual actuals (occupancy as a 0–1 fraction). */
export interface AnnualActualInput {
  month: number;
  rnSold?: number | null;
  /** Occupancy as a 0–1 fraction. */
  occActual?: number | null;
  arrActual?: number | null;
  revActual?: number | null;
}

/**
 * Read the fixed actuals for a property + year, keyed by month (1–12). The map
 * is ordered by month ascending, so `[...map.values()]` is a month-ordered list.
 */
export async function getAnnualActuals(
  propertyId: string,
  year: number,
): Promise<Map<number, AnnualActualMonth>> {
  const rows = await prisma.weeklyActual.findMany({
    where: { propertyId, year },
    orderBy: { month: "asc" },
    select: { month: true, rnSold: true, occActual: true, arrActual: true, revActual: true },
  });
  const map = new Map<number, AnnualActualMonth>();
  for (const r of rows) map.set(r.month, r);
  return map;
}

/**
 * Write the actuals for a property + year.
 *
 * - **merge** (default for imports): only the months provided are upserted;
 *   other months are left untouched. This is required for the PMS push, which
 *   may carry a partial range (e.g. the scraped month through year-end) and
 *   must never wipe earlier months of the year.
 * - **replace** (the editor grid): all 12 months are considered — a month with
 *   at least one value is upserted, a month with no values is deleted, so
 *   blanking a cell in the grid clears it.
 *
 * Occupancy is taken (and stored) as a 0–1 fraction. Returns the number of
 * months upserted (months deleted/left empty are not counted).
 */
export async function saveAnnualActuals(
  propertyId: string,
  year: number,
  items: AnnualActualInput[],
  /** Run inside an existing transaction. */
  tx?: Prisma.TransactionClient,
  opts?: { merge?: boolean },
): Promise<number> {
  const merge = opts?.merge ?? true;
  const byMonth = new Map<number, AnnualActualInput>();
  for (const it of items) {
    if (!Number.isInteger(it.month) || it.month < 1 || it.month > 12) continue;
    byMonth.set(it.month, it);
  }

  let written = 0;
  const run = async (client: Prisma.TransactionClient) => {
    const months = merge
      ? [...byMonth.keys()].sort((a, b) => a - b)
      : Array.from({ length: 12 }, (_, i) => i + 1);
    for (const month of months) {
      const it = byMonth.get(month);
      const rnSold = it?.rnSold ?? null;
      const occActual = it?.occActual ?? null;
      const arrActual = it?.arrActual ?? null;
      const revActual = it?.revActual ?? null;
      const hasAny =
        rnSold != null || occActual != null || arrActual != null || revActual != null;

      if (!hasAny) {
        // Replace mode clears an empty month; merge mode leaves it untouched.
        if (!merge) await client.weeklyActual.deleteMany({ where: { propertyId, year, month } });
        continue;
      }
      await client.weeklyActual.upsert({
        where: { propertyId_year_month: { propertyId, year, month } },
        update: { rnSold, occActual, arrActual, revActual },
        create: { propertyId, year, month, rnSold, occActual, arrActual, revActual },
      });
      written++;
    }
  };

  if (tx) await run(tx);
  else await prisma.$transaction(run);
  return written;
}

/** True if the property + year has any annual actuals (Section B "done" flag). */
export async function hasAnnualActuals(propertyId: string, year: number): Promise<boolean> {
  const n = await prisma.weeklyActual.count({ where: { propertyId, year } });
  return n > 0;
}
