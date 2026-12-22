/**
 * Marketing Calendar — pure helpers shared by the calendar UI, its AI importer
 * and the server actions. No DB and no React here. Dates are handled as plain
 * "YYYY-MM-DD" strings and months as "YYYY-MM" to stay timezone-safe.
 */

export const MARKETING_EVENT_TYPES = [
  "CONTENT",
  "CAMPAIGN",
  "EVENT",
  "INFLUENCER",
  "HOLIDAY",
  "DEADLINE",
] as const;
export type MarketingEventType = (typeof MARKETING_EVENT_TYPES)[number];

export interface EventTypeMeta {
  value: MarketingEventType;
  label: string;
  /** Tailwind classes for the event pill / legend swatch. */
  chip: string;
}

export const EVENT_TYPE_META: EventTypeMeta[] = [
  {
    value: "CONTENT",
    label: "Content",
    chip: "bg-brand-teal/15 text-brand-teal",
  },
  {
    value: "CAMPAIGN",
    label: "Campaign",
    chip: "bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]",
  },
  {
    value: "EVENT",
    label: "Event",
    chip: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  },
  {
    value: "INFLUENCER",
    label: "Influencer",
    chip: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  },
  {
    value: "HOLIDAY",
    label: "Holiday",
    chip: "bg-secondary text-muted-foreground",
  },
  {
    value: "DEADLINE",
    label: "Deadline",
    chip: "bg-variance-negative/10 text-variance-negative",
  },
];

const META_BY_VALUE = new Map(EVENT_TYPE_META.map((m) => [m.value, m]));
export function typeMeta(t: MarketingEventType): EventTypeMeta {
  return META_BY_VALUE.get(t) ?? EVENT_TYPE_META[2]!; // default: Event
}

export interface MarketingEventRow {
  id: string;
  date: string; // YYYY-MM-DD (start day)
  /** Last day of a multi-day event / campaign period; null = single day. */
  endDate: string | null; // YYYY-MM-DD
  type: MarketingEventType;
  title: string;
  unit: string | null;
  notes: string | null;
}

export interface EventDraft {
  date: string; // YYYY-MM-DD (start day)
  /** Last day of a multi-day event / campaign period; null = single day. */
  endDate: string | null; // YYYY-MM-DD
  type: MarketingEventType;
  title: string;
  unit: string | null;
  notes: string | null;
}

// ── Date helpers (UTC-based, string in / string out) ─────────────────────────

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
export const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const YMD_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const YM_RE = /^(\d{4})-(\d{2})$/;

export function isValidYmd(ymd: string): boolean {
  const m = YMD_RE.exec(ymd);
  if (!m) return false;
  const [, y, mo, d] = m.map(Number);
  const dt = new Date(Date.UTC(y!, mo! - 1, d!));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === mo! - 1 &&
    dt.getUTCDate() === d
  );
}

/** "YYYY-MM" of a "YYYY-MM-DD". */
export function monthOf(ymd: string): string {
  return ymd.slice(0, 7);
}

/** Shift a "YYYY-MM" by whole months. */
export function addMonth(ym: string, delta: number): string {
  const m = YM_RE.exec(ym);
  const y = m ? Number(m[1]) : 1970;
  const mo = m ? Number(m[2]) : 1;
  const d = new Date(Date.UTC(y, mo - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** "December 2026" for a "YYYY-MM". */
export function monthLabel(ym: string): string {
  const m = YM_RE.exec(ym);
  if (!m) return ym;
  return `${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
}

/** Today's local date as "YYYY-MM-DD". */
export function todayYmd(): string {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`;
}

/** The current month as "YYYY-MM". */
export function thisMonth(): string {
  return todayYmd().slice(0, 7);
}

export interface MonthCell {
  /** "YYYY-MM-DD" for a real day, or null for a leading/trailing blank. */
  ymd: string | null;
  day: number | null;
}

/** The month's calendar grid, padded with blanks to whole weeks (Sun-first). */
export function monthCells(ym: string): MonthCell[] {
  const m = YM_RE.exec(ym);
  const y = m ? Number(m[1]) : 1970;
  const mo = m ? Number(m[2]) : 1;
  const firstWeekday = new Date(Date.UTC(y, mo - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  const cells: MonthCell[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push({ ymd: null, day: null });
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ ymd: `${ym}-${String(d).padStart(2, "0")}`, day: d });
  }
  while (cells.length % 7 !== 0) cells.push({ ymd: null, day: null });
  return cells;
}

/** "Fri · 5 Dec" style label for a day, for list/table views. */
export function dayLabel(ymd: string): string {
  const m = YMD_RE.exec(ymd);
  if (!m) return ymd;
  const [, y, mo, d] = m.map(Number);
  const dt = new Date(Date.UTC(y!, mo! - 1, d!));
  return `${WEEKDAYS[dt.getUTCDay()]} · ${d} ${(MONTHS[mo! - 1] ?? "").slice(0, 3)}`;
}

/** Short "5 Dec" day label (no weekday). */
export function shortDay(ymd: string): string {
  const m = YMD_RE.exec(ymd);
  if (!m) return ymd;
  const [, , mo, d] = m.map(Number);
  return `${d} ${(MONTHS[mo! - 1] ?? "").slice(0, 3)}`;
}

// ── Multi-day event helpers (a single-day event has endDate === null) ─────────

type DatedEvent = { date: string; endDate: string | null };

/** The effective last day of an event (its start when single-day). */
export function eventEndDay(ev: DatedEvent): string {
  return ev.endDate && ev.endDate > ev.date ? ev.endDate : ev.date;
}

/** Whether a (possibly multi-day) event covers a given "YYYY-MM-DD". */
export function eventCoversDay(ev: DatedEvent, ymd: string): boolean {
  return ymd >= ev.date && ymd <= eventEndDay(ev);
}

/** Inclusive day count of an event (1 for a single-day event). */
export function eventDayCount(ev: DatedEvent): number {
  const a = Date.parse(`${ev.date}T00:00:00Z`);
  const b = Date.parse(`${eventEndDay(ev)}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 1;
  return Math.max(1, Math.round((b - a) / 86_400_000) + 1);
}

/** "5 Dec", "5–8 Dec" (same month) or "28 Dec – 3 Jan" for a date range. */
export function eventRangeLabel(ev: DatedEvent): string {
  const end = eventEndDay(ev);
  if (end === ev.date) return shortDay(ev.date);
  const s = YMD_RE.exec(ev.date);
  const e = YMD_RE.exec(end);
  if (!s || !e) return shortDay(ev.date);
  const sY = Number(s[1]);
  const sMo = Number(s[2]);
  const sD = Number(s[3]);
  const eY = Number(e[1]);
  const eMo = Number(e[2]);
  const eD = Number(e[3]);
  const sMon = (MONTHS[sMo - 1] ?? "").slice(0, 3);
  const eMon = (MONTHS[eMo - 1] ?? "").slice(0, 3);
  if (sY === eY && sMo === eMo) return `${sD}–${eD} ${eMon}`;
  if (sY === eY) return `${sD} ${sMon} – ${eD} ${eMon}`;
  return `${sD} ${sMon} ${sY} – ${eD} ${eMon} ${eY}`;
}

// ── Normalisation + AI coercion ──────────────────────────────────────────────

/** Validate + clean one event; returns null when unusable (no title / bad date). */
export function normalizeEventDraft(raw: {
  date?: unknown;
  endDate?: unknown;
  type?: unknown;
  title?: unknown;
  unit?: unknown;
  notes?: unknown;
}): EventDraft | null {
  const title = String(raw.title ?? "").trim();
  const date = String(raw.date ?? "").trim();
  if (!title || !isValidYmd(date)) return null;
  // An end date is kept only when it's valid and AFTER the start; same-day or
  // earlier collapses to a single-day event (endDate = null).
  const endRaw = String(raw.endDate ?? "").trim();
  const endDate = endRaw && isValidYmd(endRaw) && endRaw > date ? endRaw : null;
  const typeRaw = String(raw.type ?? "")
    .trim()
    .toUpperCase();
  const type = (MARKETING_EVENT_TYPES as readonly string[]).includes(typeRaw)
    ? (typeRaw as MarketingEventType)
    : "EVENT";
  const unit = String(raw.unit ?? "").trim() || null;
  const notes = String(raw.notes ?? "").trim() || null;
  return { date, endDate, type, title, unit, notes };
}

const TYPE_ALIASES: Record<string, MarketingEventType> = {
  content: "CONTENT",
  post: "CONTENT",
  reel: "CONTENT",
  social: "CONTENT",
  campaign: "CAMPAIGN",
  promo: "CAMPAIGN",
  promotion: "CAMPAIGN",
  gala: "EVENT",
  launch: "EVENT",
  influencer: "INFLUENCER",
  kol: "INFLUENCER",
  visit: "INFLUENCER",
  holiday: "HOLIDAY",
  deadline: "DEADLINE",
  due: "DEADLINE",
  event: "EVENT",
};

/** Resolve a loose type string: exact enum, exact alias, then alias-as-word. */
export function resolveEventType(raw: string): MarketingEventType {
  const s = raw.trim().toLowerCase();
  if (!s) return "EVENT";
  if ((MARKETING_EVENT_TYPES as readonly string[]).includes(s.toUpperCase())) {
    return s.toUpperCase() as MarketingEventType;
  }
  if (TYPE_ALIASES[s]) return TYPE_ALIASES[s];
  // Substring match, most-specific aliases first ("event" is the last fallback).
  for (const [k, v] of Object.entries(TYPE_ALIASES)) {
    if (s.includes(k)) return v;
  }
  return "EVENT";
}

const MONTH_NAMES: Record<string, number> = {};
MONTHS.forEach((m, i) => {
  MONTH_NAMES[m.toLowerCase()] = i + 1;
  MONTH_NAMES[m.slice(0, 3).toLowerCase()] = i + 1;
});

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Parse a loose date string into "YYYY-MM-DD". Accepts ISO, "D/M/YYYY"
 * (Indonesian order), "Dec 5" / "5 Dec" / "December 5, 2026". `refYear` fills in
 * a missing year. Returns null when it can't be read.
 */
export function parseLooseDate(raw: string, refYear: number): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (YMD_RE.test(s)) return isValidYmd(s) ? s : null;

  // D/M/Y or D-M-Y (Indonesian day-first)
  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s);
  if (dmy) {
    const d = Number(dmy[1]);
    const mo = Number(dmy[2]);
    let y = Number(dmy[3]);
    if (y < 100) y += 2000;
    const ymd = `${y}-${pad(mo)}-${pad(d)}`;
    return isValidYmd(ymd) ? ymd : null;
  }

  // Month-name forms: "Dec 5", "5 Dec", "December 5, 2026", "5 December 2026"
  const lower = s.toLowerCase().replace(/,/g, " ");
  const tokens = lower.split(/\s+/).filter(Boolean);
  let mo: number | null = null;
  let day: number | null = null;
  let year: number | null = null;
  for (const t of tokens) {
    if (MONTH_NAMES[t] != null) mo = MONTH_NAMES[t]!;
    else if (/^\d{4}$/.test(t)) year = Number(t);
    else if (/^\d{1,2}$/.test(t) && day == null) day = Number(t);
  }
  if (mo == null || day == null) return null;
  const ymd = `${year ?? refYear}-${pad(mo)}-${pad(day)}`;
  return isValidYmd(ymd) ? ymd : null;
}

/**
 * Coerce the AI's JSON (an array, or `{events:[…]}`) into clean drafts. Each item
 * may carry a loose date and type; `refYear` fills a missing year. Unusable rows
 * are dropped.
 */
export function coerceEventList(
  parsed: unknown,
  refYear: number,
): EventDraft[] {
  const arr = Array.isArray(parsed)
    ? parsed
    : parsed &&
        typeof parsed === "object" &&
        Array.isArray((parsed as { events?: unknown }).events)
      ? (parsed as { events: unknown[] }).events
      : [];
  const out: EventDraft[] = [];
  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const date = parseLooseDate(String(o.date ?? o.day ?? ""), refYear);
    if (!date) continue;
    const endRaw = o.endDate ?? o.end ?? o.until ?? o.to ?? o.endDay ?? null;
    const endDate = endRaw ? parseLooseDate(String(endRaw), refYear) : null;
    const type = resolveEventType(String(o.type ?? o.category ?? ""));
    const draft = normalizeEventDraft({
      date,
      endDate,
      type,
      title: o.title ?? o.name ?? o.event ?? "",
      unit: o.unit ?? o.property ?? "",
      notes: o.notes ?? o.note ?? "",
    });
    if (draft) out.push(draft);
  }
  return out;
}
