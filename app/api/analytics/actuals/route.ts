import type { NextRequest } from "next/server";

import { monthlyActualsSummary, upsertMonthlyActuals, type MonthlyActualInput } from "@/lib/analytics/actuals-data";
import { toPropertyCode } from "@/lib/analytics/ingest";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";
import { logAudit } from "@/lib/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Shared-secret bearer check: SALES_API_TOKEN or the existing IMPORT_API_TOKEN. */
function checkToken(req: NextRequest): Response | null {
  const sales = (process.env.SALES_API_TOKEN ?? "").trim();
  const importTok = (process.env.IMPORT_API_TOKEN ?? "").trim();
  if (!sales && !importTok) {
    return Response.json(
      { ok: false, error: "No token configured — set SALES_API_TOKEN or IMPORT_API_TOKEN on the server." },
      { status: 503 },
    );
  }
  const header = req.headers.get("authorization") ?? "";
  const sent = (header.match(/^Bearer\s+(.*)$/i)?.[1] ?? "").trim();
  if ((sales && sent === sales) || (importTok && sent === importTok)) return null;
  return Response.json({ ok: false, error: "invalid token" }, { status: 401 });
}

/** Coerce a numeric field: accepts a number or numeric string; blank → null. */
function num(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : null;
}

/**
 * Token-gated push for the Marketing Analytics PMS monthly actuals
 * (`MonthlyActual`) — the precise occupancy / ADR / RevPAR / revenue / RN-sold
 * that feed the Overview + Compare headline KPIs. Pulled per year, INDEPENDENT
 * of the weekly report's Section B, so 2024 / 2025 can be backfilled on demand.
 *
 *   Authorization: Bearer <SALES_API_TOKEN | IMPORT_API_TOKEN>
 *   Content-Type: application/json
 *
 *   {
 *     "property": "BKDS",
 *     "year": 2025,
 *     "source": "vhp:yearly-forecast",         // optional, for the audit log
 *     "months": [
 *       { "month": 1, "rnSold": 432, "occupancy": 0.7742,
 *         "adr": 1676853, "revenue": 724400686 },   // occupancy may be a percent (77.42)
 *       { "month": 2, "rnSold": 388, "occupancy": 0.73, "adr": 1710000, "revenue": 663480000 }
 *     ]
 *   }
 *
 * Merge-upsert on (property, year, month): only the months sent are touched, so
 * a partial-year push never wipes other months. RevPAR is optional (derived from
 * revenue ÷ available room-nights when absent). Excluded from auth middleware.
 */
export async function POST(req: NextRequest) {
  const authError = checkToken(req);
  if (authError) return authError;
  if (!rateLimit(req, "api-analytics-actuals", 30, 60_000)) return tooManyRequests();

  let body: Record<string, unknown>;
  try {
    body = ((await req.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "invalid JSON body." }, { status: 400 });
  }

  const property = toPropertyCode(body.property);
  if (!property) {
    return Response.json({ ok: false, error: 'property must be "BKDS", "BKDU" or "BKV".' }, { status: 400 });
  }

  const year = num(body.year);
  if (year == null || !Number.isInteger(year) || year < 2000 || year > 2100) {
    return Response.json({ ok: false, error: "year must be a whole number between 2000 and 2100." }, { status: 400 });
  }

  if (!Array.isArray(body.months) || body.months.length === 0) {
    return Response.json({ ok: false, error: "months[] is required (one entry per month)." }, { status: 400 });
  }

  const items: MonthlyActualInput[] = [];
  for (const raw of body.months as unknown[]) {
    if (!raw || typeof raw !== "object") continue;
    const m = raw as Record<string, unknown>;
    const month = num(m.month);
    if (month == null || !Number.isInteger(month) || month < 1 || month > 12) continue;
    items.push({
      month,
      rnSold: num(m.rnSold),
      occupancy: num(m.occupancy),
      adr: num(m.adr),
      revpar: num(m.revpar),
      revenue: num(m.revenue),
    });
  }
  if (items.length === 0) {
    return Response.json({ ok: false, error: "no valid months found (each needs a month 1–12 and at least one value)." }, { status: 422 });
  }

  const source = typeof body.source === "string" ? body.source : "api";
  try {
    const written = await upsertMonthlyActuals(property, year, items, source);
    if (written === 0) {
      return Response.json({ ok: false, error: "every month was empty — nothing written." }, { status: 422 });
    }
    await logAudit("analytics_actuals_import", `${property} ${year}`, {
      source,
      months: written,
    }).catch(() => {});
    return Response.json({
      ok: true,
      property,
      year,
      written,
      message: `Saved ${written} month(s) of actuals for ${property} ${year}.`,
    });
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "actuals import failed." }, { status: 500 });
  }
}

/** Verify what landed: GET (same token) → months present per (property, year). */
export async function GET(req: NextRequest) {
  const authError = checkToken(req);
  if (authError) return authError;
  const summary = await monthlyActualsSummary();
  return Response.json({ ok: true, ...summary });
}
