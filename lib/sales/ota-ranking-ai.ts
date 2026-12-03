/**
 * AI extraction for the OTA Ranking Tracker. Sends pasted text or a screenshot
 * (an OTA ranking panel / Tripadvisor listing) to Groq and returns clean
 * ranking rows for preview — nothing is written here. Reuses the weekly Groq
 * client.
 */

import {
  normalizeRankings,
  type NormalRankingRow,
  type RawMonthlyRankingRow,
} from "@/lib/sales/ota-ranking-logic";
import {
  groqChat,
  isGroqConfigured,
  parseJsonLoose,
  type GroqImage,
} from "@/lib/weekly/groq";

const SYSTEM = `You extract HOTEL OTA RANKING positions from pasted text or a screenshot into STRICT JSON. The tracked platforms are Booking.com, Expedia and Tripadvisor. A "rank" is the hotel's position in its market/area (a smaller number is better, e.g. #3). "totalInMarket" is how many properties are ranked in that market (e.g. "3 of 48" → rank 3, total 48). "rating" is the review score (Booking/Expedia ~0-10, Tripadvisor ~0-5).

Return ONLY this JSON (no prose, no code fences):
{"rankings":[{"platform":"Booking.com","rank":<int>,"totalInMarket":<int|null>,"rating":<number|null>}]}

Rules:
- Only the three platforms above; ignore anything else (Agoda, Google, etc.).
- rank is REQUIRED and positive; drop a platform you can't read a rank for.
- Strip "#", "of", thousands separators: "#3 of 1,248" → rank 3, totalInMarket 1248.
- Use null when totalInMarket or rating isn't shown. Never invent numbers.`;

export async function extractOtaRankings(input: {
  text?: string | null;
  image?: GroqImage | null;
}): Promise<
  { ok: true; rankings: NormalRankingRow[] } | { ok: false; error: string }
> {
  if (!isGroqConfigured()) {
    return {
      ok: false,
      error:
        "AI extraction is not configured — set GROQ_API_KEY on the server.",
    };
  }
  const text = input.text?.trim();
  if (!text && !input.image) {
    return {
      ok: false,
      error: "Paste the ranking text or attach a screenshot first.",
    };
  }

  const user = text
    ? `Extract the OTA ranking rows from this data:\n\n${text}`
    : "Extract the OTA ranking rows from the attached screenshot.";

  try {
    const raw = await groqChat({
      system: SYSTEM,
      user,
      image: input.image ?? null,
      jsonMode: !input.image,
      temperature: 0,
      maxTokens: 1500,
    });
    const parsed = parseJsonLoose(raw) as { rankings?: unknown };
    const rows = Array.isArray(parsed?.rankings)
      ? (parsed.rankings as never[])
      : [];
    const { rows: rankings } = normalizeRankings(rows);
    if (rankings.length === 0) {
      return {
        ok: false,
        error:
          "No ranking rows could be read from that input — check the format and try again.",
      };
    }
    return { ok: true, rankings };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "AI extraction failed.",
    };
  }
}

const MATRIX_SYSTEM = `You extract a HOTEL OTA RANKING HISTORY from pasted text or a screenshot into STRICT JSON. Tracked platforms: Booking.com, Expedia, Tripadvisor. A "rank" is the hotel's position in its market/area (a smaller number is better, e.g. #3).

The input is usually a WIDE TABLE: each ROW is a platform and each COLUMN is a month. The month columns are often grouped under YEAR headers — e.g. a "2025" header spanning Oct/Nov/Dec and a "2026" header spanning Jan…Dec. Read EVERY platform × month cell.

Return ONLY this JSON (no prose, no code fences):
{"rows":[{"platform":"Booking.com","period":"2025-10","rank":24,"totalInMarket":null,"rating":null}]}

Rules:
- period is "YYYY-MM". Work out the year for each month from the year-group header above it; months are Jan=01 … Dec=12. If a cell's month sits under the "2025" group it is 2025-MM; under "2026" it is 2026-MM.
- Output ONE row for EVERY cell that shows a rank number — do NOT summarise, average, or keep only the latest month. A 3-platform × 14-month table should yield up to 42 rows.
- Only the three platforms above; ignore any other row (Agoda, Google, a "No"/index column, totals, etc.).
- rank is REQUIRED and a positive integer; skip a cell that is blank, a dash, or not a number.
- totalInMarket: the market size when a cell shows "N of M" (→ M), else null. rating: a review score when shown (Booking/Expedia ~0–10, Tripadvisor ~0–5), else null. Strip "#", "of" and thousands separators.
- Never invent numbers.
- If the input is a SINGLE snapshot with no month columns (e.g. "Booking.com #5 of 1,248 · 9.1"), output one row per platform with "period":null.`;

/**
 * AI extraction for a MULTI-MONTH ranking matrix (backfilling the 12-month
 * trend). Returns raw rows (each with an optional "period") for the caller to
 * normalise — a single snapshot comes back as rows with period:null, which the
 * caller routes to the single-month form instead.
 */
export async function extractOtaRankingMatrix(input: {
  text?: string | null;
  image?: GroqImage | null;
}): Promise<
  { ok: true; rows: RawMonthlyRankingRow[] } | { ok: false; error: string }
> {
  if (!isGroqConfigured()) {
    return {
      ok: false,
      error:
        "AI extraction is not configured — set GROQ_API_KEY on the server.",
    };
  }
  const text = input.text?.trim();
  if (!text && !input.image) {
    return {
      ok: false,
      error: "Paste the ranking table or attach a screenshot first.",
    };
  }

  const user = text
    ? `Extract the OTA ranking history from this table:\n\n${text}`
    : "Extract the OTA ranking history from the attached screenshot.";

  try {
    const raw = await groqChat({
      system: MATRIX_SYSTEM,
      user,
      image: input.image ?? null,
      jsonMode: !input.image,
      temperature: 0,
      maxTokens: 4000, // up to ~42 rows of compact JSON
    });
    const parsed = parseJsonLoose(raw) as { rows?: unknown };
    const rows = Array.isArray(parsed?.rows)
      ? (parsed.rows as RawMonthlyRankingRow[])
      : [];
    return { ok: true, rows };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "AI extraction failed.",
    };
  }
}
