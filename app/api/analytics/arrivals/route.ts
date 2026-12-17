import type { NextRequest } from "next/server";

import { applyArrivals } from "@/lib/analytics/apply";
import { arrivalsFromRows, parseArrivalWorkbook, toPropertyCode, type RawArrivalInput } from "@/lib/analytics/ingest";
import { prisma } from "@/lib/prisma";
import { rateLimit, tooManyRequests } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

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

/**
 * Token-gated RAW push for the Marketing Analytics `Arrival` fact table, fed by
 * the VHP "Arrival Guest" scrape. Two shapes:
 *
 *   Authorization: Bearer <SALES_API_TOKEN | IMPORT_API_TOKEN>
 *
 *   // (a) structured rows for ONE property
 *   { "property": "BKDS", "source": "vhp:arrival-guest",
 *     "arrivals": [ { "reservationNumber": "11855", "arrival": "2026-06-01",
 *                     "nights": 2, "rate": 3364141, "roomType": "1BSUI",
 *                     "nationality": "GBR", "agent": "Booking.com",
 *                     "created": "2026-05-19" }, ... ] }
 *
 *   // (b) a raw .xlsx workbook (base64), one or many sheets
 *   { "workbookBase64": "<xlsx base64>", "fallbackProperty": "BKDU", "source": "upload" }
 *
 *   // (c) the raw VHP "Arrival Guest" CSV text, verbatim — the SAME body the
 *   //     /api/sales/guests feed accepts, so the scraper posts one export to both
 *   { "property": "BKDS", "csv": "<the full CSV text>", "source": "vhp:arrival-guest" }
 *
 * Inserts are idempotent on (propertyCode, reservationNumber): a re-push adds
 * only new reservations. Excluded from auth middleware.
 */
export async function POST(req: NextRequest) {
  const authError = checkToken(req);
  if (authError) return authError;
  if (!rateLimit(req, "api-analytics-arrivals", 30, 60_000)) return tooManyRequests();

  let body: Record<string, unknown>;
  try {
    body = ((await req.json()) ?? {}) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "invalid JSON body." }, { status: 400 });
  }

  try {
    // (b)/(c) raw file push — a base64 .xlsx workbook, or the raw Arrival Guest
    // CSV text (the same `{property, csv}` body the /api/sales/guests feed takes).
    const workbookBase64 = typeof body.workbookBase64 === "string" ? body.workbookBase64.trim() : "";
    const csvText = typeof body.csv === "string" ? body.csv.trim() : "";
    if (workbookBase64 || csvText) {
      // `property` is accepted as an alias for `fallbackProperty` so the scraper
      // can post an identical body to this endpoint and /api/sales/guests.
      const fallbackProperty = toPropertyCode(body.fallbackProperty ?? body.property) ?? undefined;
      // A single-property CSV export has no property token in its sheet name, so
      // the property must come from the request or every row is dropped.
      if (csvText && !workbookBase64 && !fallbackProperty) {
        return Response.json({ ok: false, error: 'property must be "BKDS", "BKDU" or "BKV" when sending csv.' }, { status: 400 });
      }
      const buf = workbookBase64 ? Buffer.from(workbookBase64, "base64") : Buffer.from(csvText, "utf8");
      // CSV cells are read raw so VHP's ambiguous DMY dates aren't mis-coerced.
      const parsed = parseArrivalWorkbook(buf, { fallbackProperty, rawText: !workbookBase64 });
      const result = await applyArrivals(parsed.records, {
        source: typeof body.source === "string" ? body.source : workbookBase64 ? "vhp:workbook" : "vhp:arrival-guest",
        fileName: typeof body.fileName === "string" ? body.fileName : undefined,
        rowsSeen: parsed.rowsSeen,
        rowsSkipped: parsed.skipped,
      });
      return Response.json({ ...result, parse: { rowsSeen: parsed.rowsSeen, skipped: parsed.skipped, duplicates: parsed.duplicates, sheets: parsed.sheets.length } }, { status: result.ok ? 200 : 422 });
    }

    // (a) structured rows for one property.
    const property = toPropertyCode(body.property);
    if (!property) {
      return Response.json({ ok: false, error: 'property must be "BKDS", "BKDU" or "BKV" (or send workbookBase64).' }, { status: 400 });
    }
    if (!Array.isArray(body.arrivals) || body.arrivals.length === 0) {
      return Response.json({ ok: false, error: "arrivals[] is required." }, { status: 400 });
    }
    const parsed = arrivalsFromRows(body.arrivals as RawArrivalInput[], {
      property,
      source: typeof body.source === "string" ? body.source : "vhp:arrival-guest",
    });
    const result = await applyArrivals(parsed.records, {
      source: typeof body.source === "string" ? body.source : "vhp:arrival-guest",
      rowsSeen: parsed.rowsSeen,
      rowsSkipped: parsed.skipped,
    });
    return Response.json({ ...result, parse: { rowsSeen: parsed.rowsSeen, skipped: parsed.skipped, duplicates: parsed.duplicates } }, { status: result.ok ? 200 : 422 });
  } catch (e) {
    return Response.json({ ok: false, error: e instanceof Error ? e.message : "arrival import failed." }, { status: 500 });
  }
}

/** Verify what landed: GET (same token) → totals + per-property counts + span. */
export async function GET(req: NextRequest) {
  const authError = checkToken(req);
  if (authError) return authError;

  const [total, byProp, min, max] = await Promise.all([
    prisma.arrival.count(),
    prisma.arrival.groupBy({ by: ["propertyCode"], _count: { _all: true } }),
    prisma.arrival.findFirst({ orderBy: { arrivalDate: "asc" }, select: { arrivalDate: true } }),
    prisma.arrival.findFirst({ orderBy: { arrivalDate: "desc" }, select: { arrivalDate: true } }),
  ]);
  return Response.json({
    ok: true,
    total,
    byProperty: byProp.map((p) => ({ property: p.propertyCode, count: p._count._all })),
    span: {
      min: min?.arrivalDate ? min.arrivalDate.toISOString().slice(0, 10) : null,
      max: max?.arrivalDate ? max.arrivalDate.toISOString().slice(0, 10) : null,
    },
  });
}
