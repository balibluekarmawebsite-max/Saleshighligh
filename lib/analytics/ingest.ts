/**
 * Ingestion for the VHP "Arrival Guest" workbook / scraper feed.
 *
 * The VHP export is messy and was validated carefully against a real 137-sheet
 * sample, so the rules below are deliberate, not incidental:
 *
 *  - Columns are mapped by header NAME (fuzzy), never by position — the sample
 *    had ~20 distinct header layouts.
 *  - Cells are read RAW (`raw:true` + `cellDates:true`); a narrow VHP date
 *    column renders as "####" when read as formatted text, which silently
 *    dropped dates in an earlier naive pass.
 *  - Text dates are D/M/Y in some sheets and M/D/Y in others, so each sheet's
 *    date LOCALE is detected from its own unambiguous rows (any component > 12)
 *    before any date is parsed.
 *  - Sheet names are chaotic (old codes BKS/BKU, property-before-month, 2-digit
 *    years, lower-case, one mislabelled) and are normalised to a property +
 *    year + month.
 *  - Reservations are de-duplicated on (propertyCode, reservationNumber).
 *
 * Pure helpers are exported individually so they unit-test without a workbook.
 */

import * as XLSX from "xlsx";

import {
  CHANNEL_RULES,
  KNOWN_ROOM_CODES,
  UNMAPPED_ROOM_CODE,
  type Channel,
} from "@/lib/analytics/constants";
import type {
  ArrivalRecord,
  IngestIssue,
  IngestResult,
  IngestSheetSummary,
} from "@/lib/analytics/types";
import { PROPERTY_BY_CODE, type PropertyCode } from "@/lib/constants";
import { resolveCountry } from "@/lib/sales/countries";

const PROPERTY_CODES = Object.keys(PROPERTY_BY_CODE) as PropertyCode[];

// ─── Small pure helpers ──────────────────────────────────────────────────────

/** Parse a numeric cell (IDR amount or count). Handles thousands separators. */
export function parseNumber(v: unknown): number | null {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  // Strip currency text, spaces and thousands separators. Keep a single decimal
  // point: VHP amounts are integers, so drop "," and "." used as groupers.
  const s = String(v)
    .replace(/[^\d.,-]/g, "")
    .replace(/,/g, "");
  if (!s) return null;
  // If multiple dots remain they are thousands separators → drop all.
  const cleaned = (s.match(/\./g)?.length ?? 0) > 1 ? s.replace(/\./g, "") : s;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** Upper-case + strip all whitespace from a PMS room code. */
export function normalizeRoomCode(v: unknown): string {
  return String(v ?? "")
    .toUpperCase()
    .replace(/\s+/g, "")
    .trim();
}

/**
 * Resolve a raw room code to a canonical capacity code for the property.
 * Unknown codes fall back to the UNMAPPED sentinel (still counted at property
 * level, just not attributable to a room type).
 */
export function canonicalRoomCode(
  property: PropertyCode,
  rawCode: unknown,
): { code: string; mapped: boolean; physicalRooms: number } {
  const code = normalizeRoomCode(rawCode);
  if (code && KNOWN_ROOM_CODES[property].has(code)) {
    // physicalRooms stays 1 in v1 (combining-unit double-occupancy deferred).
    return { code, mapped: true, physicalRooms: 1 };
  }
  return { code: code || UNMAPPED_ROOM_CODE, mapped: false, physicalRooms: 1 };
}

/** Normalise the booking agent string: strip the ", T&T" suffix, collapse space. */
export function normalizeAgent(v: unknown): string | null {
  const s = String(v ?? "")
    .replace(/[,\s]+t&t\s*$/i, "") // trailing ", T&T" marker
    .replace(/\s+/g, " ")
    .trim();
  return s || null;
}

/** Classify a (normalised) agent string into a channel + finer detail. */
export function classifyChannel(agent: string | null): { channel: Channel; detail: string | null } {
  if (!agent) return { channel: "OTHER", detail: null };
  const hay = agent.toLowerCase();
  for (const rule of CHANNEL_RULES) {
    if (rule.test.test(hay)) return { channel: rule.channel, detail: rule.detail ?? agent };
  }
  // An unmatched non-empty agent is most often a travel agent / company name.
  return { channel: "AGENT", detail: agent };
}

// ─── Sheet-name parsing ──────────────────────────────────────────────────────

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

/** Old / alias property tokens → canonical code. */
const PROP_ALIASES: Record<string, PropertyCode> = {
  BKS: "BKDS", BKDS: "BKDS",
  BKU: "BKDU", BKDU: "BKDU",
  BKV: "BKV", BKDV: "BKV",
};

/**
 * Parse a VHP sheet name into { propertyCode, year, month }. Tolerates:
 * "2023 JAN BKS", "BKDU JUN,26", "Jan 2025 BKV", lower-case, 2-digit years, and
 * the one mislabelled "2024  NOV 2024" sheet (no property token → caller may
 * supply a fallback).
 */
export function parseSheetName(
  name: string,
): { propertyCode: PropertyCode | null; year: number | null; month: number | null } {
  const raw = String(name ?? "").trim();
  const upper = raw.toUpperCase();

  // Property token (old or new), matched as a whole word.
  let propertyCode: PropertyCode | null = null;
  for (const token of Object.keys(PROP_ALIASES).sort((a, b) => b.length - a.length)) {
    if (new RegExp(`\\b${token}\\b`).test(upper)) {
      propertyCode = PROP_ALIASES[token]!;
      break;
    }
  }

  // Month token.
  let month: number | null = null;
  const monthMatch = upper.match(/\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*\b/);
  if (monthMatch) month = MONTHS[monthMatch[1]!.toLowerCase()] ?? null;

  // Year: a 4-digit year anywhere, else a 2-digit year next to the month.
  let year: number | null = null;
  const y4 = upper.match(/\b(20\d{2})\b/);
  if (y4) {
    year = Number(y4[1]);
  } else {
    const y2 = upper.match(/[,\s'](\d{2})\b/) ?? upper.match(/(\d{2})\b/);
    if (y2) {
      const n = Number(y2[1]);
      if (n >= 20 && n <= 99) year = 2000 + n;
    }
  }

  return { propertyCode, year, month };
}

// ─── Date parsing (locale-aware) ─────────────────────────────────────────────

/** Excel serial date (days since 1899-12-30) → a UTC-midnight Date. */
export function excelSerialToDate(serial: number): Date | null {
  if (!Number.isFinite(serial) || serial <= 0) return null;
  const ms = Math.round(serial) * 86_400_000 + Date.UTC(1899, 11, 30);
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Split a textual date into its three numeric parts, or null. */
export function parseDateParts(s: string): { a: number; b: number; c: number } | null {
  const m = String(s).trim().match(/^(\d{1,4})[\/\-.](\d{1,2})[\/\-.](\d{1,4})/);
  if (!m) return null;
  return { a: Number(m[1]), b: Number(m[2]), c: Number(m[3]) };
}

function normYear(y: number): number {
  if (y >= 1000) return y;
  return y < 70 ? 2000 + y : 1900 + y;
}

/**
 * Build a UTC Date from three parts given a locale. For an ISO-looking first
 * part (4-digit year) we always treat it as Y/M/D regardless of locale.
 */
export function buildDate(
  parts: { a: number; b: number; c: number },
  locale: "DMY" | "MDY",
): Date | null {
  const { a, b, c } = parts;
  let year: number, month: number, day: number;
  if (a >= 1000) {
    // Y/M/D (ISO).
    year = a; month = b; day = c;
  } else {
    year = normYear(c);
    if (locale === "MDY") { month = a; day = b; } else { day = a; month = b; }
  }
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Detect the textual date locale of a column from its own rows: the first row
 * whose components disambiguate (one part > 12) wins. Falls back to DMY (the
 * VHP default) when every value is ambiguous or numeric/Date (which need no
 * locale).
 */
export function detectDateLocale(values: unknown[]): "DMY" | "MDY" {
  let dmyVotes = 0;
  let mdyVotes = 0;
  for (const v of values) {
    if (typeof v !== "string") continue;
    const p = parseDateParts(v);
    if (!p || p.a >= 1000) continue;
    if (p.a > 12 && p.b <= 12) dmyVotes += 1; // first part must be a day
    else if (p.b > 12 && p.a <= 12) mdyVotes += 1; // second part must be a day
  }
  return mdyVotes > dmyVotes ? "MDY" : "DMY";
}

/** Parse any cell (number serial / Date / string) into a UTC-midnight Date. */
export function parseCellDate(v: unknown, locale: "DMY" | "MDY"): Date | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    // SheetJS Dates are constructed in local time; re-anchor to UTC midnight.
    return new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate()));
  }
  if (typeof v === "number") return excelSerialToDate(v);
  const parts = parseDateParts(String(v));
  if (!parts) {
    const t = Date.parse(String(v));
    if (!Number.isFinite(t)) return null;
    const d = new Date(t);
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  }
  return buildDate(parts, locale);
}

// ─── Header mapping ──────────────────────────────────────────────────────────

export type ArrivalField =
  | "resno" | "rate" | "nights" | "nat" | "agent" | "roomtype"
  | "status" | "repeater" | "arrival" | "booking" | "departure" | "guests";

/** Ordered, most-specific-first header rules. First unclaimed field wins. */
const HEADER_RULES: { field: ArrivalField; test: RegExp }[] = [
  { field: "resno", test: /reserv.*(no|number|#)|res\.?\s*no|\bres#|booking.*(no|number)|folio|confirm/i },
  { field: "rate", test: /room\s*rate|\brate\b|\badr\b|room\s*charge|avg.*rate/i },
  { field: "nights", test: /night|\bstay\b|\blos\b|length\s*of\s*stay/i },
  { field: "nat", test: /nationalit|country|nation/i },
  { field: "roomtype", test: /room\s*type|room\s*categ|\brm\s*type|\btype\b|categ/i },
  { field: "agent", test: /\bagent\b|booking\s*source|\bsource\b|\bchannel\b|company|market\s*segment/i },
  { field: "status", test: /status/i },
  { field: "repeater", test: /repeat|loyal|member/i },
  { field: "booking", test: /creat|book(ing)?\s*date|booked|made\s*(on|date)|entry\s*date|reserv.*date/i },
  { field: "departure", test: /depart|check[\s-]?out|c\/o|chkout/i },
  { field: "arrival", test: /arriv|check[\s-]?in|c\/i|chkin|\betd?a\b/i },
  { field: "guests", test: /guest|\bpax\b|adult|person|occupanc/i },
];

export type HeaderMap = Partial<Record<ArrivalField, number>>;

/** Map a header row (array of cells) to column indices by field. */
export function mapHeaders(row: unknown[]): HeaderMap {
  const map: HeaderMap = {};
  const taken = new Set<ArrivalField>();
  row.forEach((cell, i) => {
    const text = String(cell ?? "").trim();
    if (!text) return;
    for (const rule of HEADER_RULES) {
      if (taken.has(rule.field)) continue;
      if (rule.test.test(text)) {
        map[rule.field] = i;
        taken.add(rule.field);
        break;
      }
    }
  });
  return map;
}

/** Count how many "important" fields a header map resolved (header-row score). */
function headerScore(map: HeaderMap): number {
  let n = 0;
  for (const f of ["resno", "arrival", "rate", "nights", "roomtype", "nat"] as ArrivalField[]) {
    if (map[f] != null) n += 1;
  }
  return n;
}

// ─── Stable synthetic reservation number ─────────────────────────────────────

function djb2(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

// ─── Row → ArrivalRecord ─────────────────────────────────────────────────────

interface RowContext {
  propertyCode: PropertyCode;
  sheet: string;
  locale: "DMY" | "MDY";
  bookingLocale: "DMY" | "MDY";
}

function cell(row: unknown[], idx: number | undefined): unknown {
  return idx == null ? undefined : row[idx];
}

function compileRow(
  row: unknown[],
  map: HeaderMap,
  ctx: RowContext,
): { record: ArrivalRecord } | { issue: string } {
  const arrivalDate = parseCellDate(cell(row, map.arrival), ctx.locale);
  if (!arrivalDate) return { issue: "missing/unparseable arrival date" };

  // Nights: explicit, else departure − arrival.
  const departureDate = parseCellDate(cell(row, map.departure), ctx.locale);
  let nights = parseNumber(cell(row, map.nights));
  if ((nights == null || nights < 1) && departureDate) {
    const diff = Math.round((departureDate.getTime() - arrivalDate.getTime()) / 86_400_000);
    if (diff >= 1) nights = diff;
  }
  if (nights == null || nights < 1) return { issue: "no usable nights / length of stay" };
  nights = Math.round(nights);

  const { code: roomCode, mapped: roomCodeMapped, physicalRooms } = canonicalRoomCode(
    ctx.propertyCode,
    cell(row, map.roomtype),
  );

  const resnoRaw = String(cell(row, map.resno) ?? "").trim();
  const nationalityRaw = String(cell(row, map.nat) ?? "").trim();
  const { code: countryCode, name: resolvedName } = resolveCountry(nationalityRaw);
  const countryName = resolvedName || "Unknown";

  const agentName = normalizeAgent(cell(row, map.agent));
  const { channel, detail: channelDetail } = classifyChannel(agentName);

  const bookingDate = parseCellDate(cell(row, map.booking), ctx.bookingLocale);
  const leadTimeDays =
    bookingDate != null
      ? Math.max(0, Math.round((arrivalDate.getTime() - bookingDate.getTime()) / 86_400_000))
      : null;

  const nightlyRate = parseNumber(cell(row, map.rate)) ?? 0;
  const guests = parseNumber(cell(row, map.guests));
  const statusRaw = String(cell(row, map.status) ?? "").trim();

  const reservationNumber =
    resnoRaw ||
    `SYN-${ctx.propertyCode}-${djb2(
      `${arrivalDate.toISOString().slice(0, 10)}|${roomCode}|${nightlyRate}|${nationalityRaw}|${agentName ?? ""}`,
    )}`;

  return {
    record: {
      propertyCode: ctx.propertyCode,
      reservationNumber,
      arrivalDate,
      departureDate,
      nights,
      physicalRooms,
      nightlyRate,
      guests: guests != null ? Math.round(guests) : null,
      roomCode,
      roomCodeMapped,
      countryCode,
      countryName,
      agentName,
      channel,
      channelDetail,
      reservationStatus: statusRaw || null,
      bookingDate,
      leadTimeDays,
      sourceSheet: ctx.sheet,
    },
  };
}

// ─── Workbook parser ─────────────────────────────────────────────────────────

export interface ParseOptions {
  /** Fallback property when a sheet name carries no property token. */
  fallbackProperty?: PropertyCode;
  /** Restrict to these sheet names (exact). Default: all. */
  onlySheets?: string[];
  /**
   * Read every cell as a raw string instead of letting SheetJS coerce types.
   * Use this for a plain **CSV** feed: SheetJS guesses `MM/DD/YYYY` for an
   * ambiguous CSV date (so VHP's `05/06/2026` = 5 June is silently read as
   * 6 May), whereas keeping the cell as the string `"05/06/2026"` lets
   * `detectDateLocale` infer DMY from the sheet's own unambiguous rows and
   * parse every row consistently. Numeric cells arrive as strings too, which
   * `parseNumber` already handles. Leave off for an `.xlsx` workbook, whose
   * date cells are real Excel serials that `cellDates` resolves exactly.
   */
  rawText?: boolean;
}

/** Parse a VHP arrival workbook (as a Buffer / ArrayBuffer) into records. */
export function parseArrivalWorkbook(data: Buffer | ArrayBuffer | Uint8Array, opts: ParseOptions = {}): IngestResult {
  const wb = XLSX.read(data, opts.rawText ? { type: "buffer", raw: true } : { type: "buffer", cellDates: true });
  const sheets: IngestSheetSummary[] = [];
  const issues: IngestIssue[] = [];
  const byKey = new Map<string, ArrivalRecord>();
  let rowsSeen = 0;
  let skipped = 0;
  let duplicates = 0;

  for (const sheetName of wb.SheetNames) {
    if (opts.onlySheets && !opts.onlySheets.includes(sheetName)) continue;
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;

    const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: null, blankrows: false });
    const parsed = parseSheetName(sheetName);
    const propertyCode = parsed.propertyCode ?? opts.fallbackProperty ?? null;

    // Find the header row (best score in the first 12 rows).
    let headerIdx = -1;
    let headerMap: HeaderMap = {};
    let bestScore = 0;
    for (let i = 0; i < Math.min(12, grid.length); i++) {
      const m = mapHeaders(grid[i] ?? []);
      const s = headerScore(m);
      if (s > bestScore) { bestScore = s; headerIdx = i; headerMap = m; }
    }

    const dataRows = headerIdx >= 0 ? grid.slice(headerIdx + 1) : [];
    const summary: IngestSheetSummary = {
      sheet: sheetName,
      propertyCode,
      year: parsed.year,
      month: parsed.month,
      rows: dataRows.length,
      kept: 0,
      skipped: 0,
    };

    if (bestScore < 2 || !propertyCode || headerMap.arrival == null) {
      // Not an arrival sheet, or no property / arrival column — skip whole sheet.
      summary.skipped = dataRows.length;
      skipped += dataRows.length;
      rowsSeen += dataRows.length;
      sheets.push(summary);
      continue;
    }

    // Detect per-column date locales from this sheet's own values.
    const arrivalVals = dataRows.map((r) => (headerMap.arrival != null ? r[headerMap.arrival] : null));
    const bookingVals = dataRows.map((r) => (headerMap.booking != null ? r[headerMap.booking] : null));
    const locale = detectDateLocale(arrivalVals);
    const bookingLocale = detectDateLocale(bookingVals);
    const ctx: RowContext = { propertyCode, sheet: sheetName, locale, bookingLocale };

    for (let r = 0; r < dataRows.length; r++) {
      const row = dataRows[r] ?? [];
      rowsSeen += 1;
      // A fully-empty row (e.g. a footer gap) isn't an error.
      if (row.every((c) => c == null || c === "")) { summary.skipped += 1; skipped += 1; continue; }

      const out = compileRow(row, headerMap, ctx);
      if ("issue" in out) {
        summary.skipped += 1;
        skipped += 1;
        if (issues.length < 500) issues.push({ sheet: sheetName, row: headerIdx + 2 + r, reason: out.issue });
        continue;
      }
      const key = `${out.record.propertyCode}|${out.record.reservationNumber}`;
      if (byKey.has(key)) { duplicates += 1; summary.skipped += 1; continue; }
      byKey.set(key, out.record);
      summary.kept += 1;
    }

    sheets.push(summary);
  }

  return { records: [...byKey.values()], rowsSeen, skipped, duplicates, sheets, issues };
}

// ─── Structured (scraper) payload ────────────────────────────────────────────

export interface RawArrivalInput {
  property?: unknown;
  reservationNumber?: unknown;
  resno?: unknown;
  arrival?: unknown;
  arrivalDate?: unknown;
  departure?: unknown;
  departureDate?: unknown;
  nights?: unknown;
  rate?: unknown;
  nightlyRate?: unknown;
  roomType?: unknown;
  roomCode?: unknown;
  nationality?: unknown;
  country?: unknown;
  agent?: unknown;
  source?: unknown;
  status?: unknown;
  bookingDate?: unknown;
  created?: unknown;
  guests?: unknown;
}

/**
 * Compile already-structured arrival rows (e.g. the scraper's JSON feed) for a
 * single property into records. Dates are ISO-ish, so no locale guessing.
 */
export function arrivalsFromRows(
  rows: RawArrivalInput[],
  ctx: { property: PropertyCode; source?: string },
): IngestResult {
  const byKey = new Map<string, ArrivalRecord>();
  const issues: IngestIssue[] = [];
  let skipped = 0;
  let duplicates = 0;

  rows.forEach((raw, i) => {
    const arrivalDate = parseCellDate(raw.arrival ?? raw.arrivalDate, "DMY");
    if (!arrivalDate) { skipped += 1; if (issues.length < 500) issues.push({ sheet: ctx.source ?? "feed", row: i + 1, reason: "missing arrival date" }); return; }
    const departureDate = parseCellDate(raw.departure ?? raw.departureDate, "DMY");
    let nights = parseNumber(raw.nights);
    if ((nights == null || nights < 1) && departureDate) {
      const diff = Math.round((departureDate.getTime() - arrivalDate.getTime()) / 86_400_000);
      if (diff >= 1) nights = diff;
    }
    if (nights == null || nights < 1) { skipped += 1; return; }
    nights = Math.round(nights);

    const { code: roomCode, mapped: roomCodeMapped, physicalRooms } = canonicalRoomCode(
      ctx.property,
      raw.roomCode ?? raw.roomType,
    );
    const { code: countryCode, name } = resolveCountry(String(raw.nationality ?? raw.country ?? "").trim());
    const agentName = normalizeAgent(raw.agent ?? raw.source);
    const { channel, detail: channelDetail } = classifyChannel(agentName);
    const bookingDate = parseCellDate(raw.bookingDate ?? raw.created, "DMY");
    const leadTimeDays =
      bookingDate != null ? Math.max(0, Math.round((arrivalDate.getTime() - bookingDate.getTime()) / 86_400_000)) : null;
    const nightlyRate = parseNumber(raw.nightlyRate ?? raw.rate) ?? 0;
    const guests = parseNumber(raw.guests);
    const resno = String(raw.reservationNumber ?? raw.resno ?? "").trim();
    const reservationNumber =
      resno || `SYN-${ctx.property}-${djb2(`${arrivalDate.toISOString().slice(0, 10)}|${roomCode}|${nightlyRate}`)}`;

    const record: ArrivalRecord = {
      propertyCode: ctx.property,
      reservationNumber,
      arrivalDate,
      departureDate,
      nights,
      physicalRooms,
      nightlyRate,
      guests: guests != null ? Math.round(guests) : null,
      roomCode,
      roomCodeMapped,
      countryCode,
      countryName: name || "Unknown",
      agentName,
      channel,
      channelDetail,
      reservationStatus: String(raw.status ?? "").trim() || null,
      bookingDate,
      leadTimeDays,
      sourceSheet: ctx.source ?? null,
    };
    const key = `${record.propertyCode}|${record.reservationNumber}`;
    if (byKey.has(key)) { duplicates += 1; return; }
    byKey.set(key, record);
  });

  return {
    records: [...byKey.values()],
    rowsSeen: rows.length,
    skipped,
    duplicates,
    sheets: [],
    issues,
  };
}

/** Narrow an arbitrary string to a PropertyCode, or null. */
export function toPropertyCode(v: unknown): PropertyCode | null {
  const s = String(v ?? "").trim().toUpperCase();
  return (PROPERTY_CODES as readonly string[]).includes(s) ? (s as PropertyCode) : null;
}
