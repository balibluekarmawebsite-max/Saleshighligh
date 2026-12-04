/**
 * Executive Summary (vs Budget) — the nine headline line items of the monthly
 * report, stored as RevenueSummary rows (one per Department: actual / budget /
 * last-year). Pure helpers shared by the Manual Entry form, its AI extractor and
 * the DB save. No DB and no React here, so this is safe to import anywhere.
 *
 * Units: OCCUPANCY is stored as a 0–1 ratio but entered and shown as a PERCENT
 * in the form (72.50 ↔ 0.7250). Every other line is a raw IDR amount.
 */

import { normalizeNumber } from "@/lib/import/number";

export type ExecDept =
  | "OCCUPANCY"
  | "ADR"
  | "REVPAR"
  | "ROOM_REVENUE"
  | "FNB"
  | "SPA_WELLNESS"
  | "GALLERY"
  | "OOD"
  | "TOTAL_REVENUE";

export interface ExecLine {
  dept: ExecDept;
  label: string;
  /** "percent": typed as % in the form, stored ÷100 as a 0–1 ratio. "idr": raw amount. */
  kind: "percent" | "idr";
  hint: string;
  /** Extra labels the AI extractor accepts for this line (lower-cased, loose). */
  aliases: string[];
}

export const EXEC_SUMMARY_LINES: ExecLine[] = [
  {
    dept: "OCCUPANCY",
    label: "Occupancy",
    kind: "percent",
    hint: "% e.g. 72.50",
    aliases: ["occ", "occupancy %", "occupancy pct"],
  },
  {
    dept: "ADR",
    label: "ADR",
    kind: "idr",
    hint: "IDR e.g. 1,850,000",
    aliases: ["average daily rate"],
  },
  {
    dept: "REVPAR",
    label: "RevPAR",
    kind: "idr",
    hint: "IDR e.g. 1,340,000",
    aliases: ["rev par", "revenue per available room"],
  },
  {
    dept: "ROOM_REVENUE",
    label: "Room Revenue",
    kind: "idr",
    hint: "IDR",
    aliases: ["rooms", "room", "rooms revenue"],
  },
  {
    dept: "FNB",
    label: "F&B",
    kind: "idr",
    hint: "IDR",
    aliases: ["f & b", "food & beverage", "food and beverage", "food beverage"],
  },
  {
    dept: "SPA_WELLNESS",
    label: "Spa & Wellness",
    kind: "idr",
    hint: "IDR",
    aliases: ["spa", "wellness", "spa wellness"],
  },
  {
    dept: "GALLERY",
    label: "Gallery",
    kind: "idr",
    hint: "IDR",
    aliases: ["boutique", "shop"],
  },
  {
    dept: "OOD",
    label: "Other Operating (OOD)",
    kind: "idr",
    hint: "IDR",
    aliases: [
      "ood",
      "other operating",
      "other operating departments",
      "others",
      "other",
    ],
  },
  {
    dept: "TOTAL_REVENUE",
    label: "Total Revenue",
    kind: "idr",
    hint: "IDR",
    aliases: ["total", "grand total", "total rev"],
  },
];

export const EXEC_DEPTS: ExecDept[] = EXEC_SUMMARY_LINES.map((l) => l.dept);
const KIND_BY_DEPT = new Map<ExecDept, "percent" | "idr">(
  EXEC_SUMMARY_LINES.map((l) => [l.dept, l.kind]),
);

export interface ExecCell {
  actual: string;
  budget: string;
  lastYear: string;
}
/** The whole form, keyed by department. All values are strings as typed. */
export type ExecForm = Record<ExecDept, ExecCell>;

export function emptyExecForm(): ExecForm {
  return Object.fromEntries(
    EXEC_SUMMARY_LINES.map((l) => [
      l.dept,
      { actual: "", budget: "", lastYear: "" },
    ]),
  ) as ExecForm;
}

/** One RevenueSummary row ready to persist (stored units: occupancy as ratio). */
export interface ExecRow {
  department: ExecDept;
  actual: number;
  budget: number;
  lastYear: number | null;
}

/** Convert a form value in DISPLAY units to STORED units for a department. */
function toStored(dept: ExecDept, n: number): number {
  return KIND_BY_DEPT.get(dept) === "percent" ? n / 100 : n;
}
/** Convert a STORED value back to DISPLAY units for a department. */
function toDisplay(dept: ExecDept, n: number): number {
  return KIND_BY_DEPT.get(dept) === "percent" ? n * 100 : n;
}

/** Tidy a number into an editable string (no thousands separators, trimmed). */
function numToStr(n: number): string {
  if (!Number.isFinite(n)) return "";
  // Keep up to 4 dp for ratios-as-percent, drop trailing zeros.
  return String(Number(n.toFixed(4)));
}

/**
 * Normalise the typed form into RevenueSummary rows. A line is only emitted when
 * BOTH actual and budget parse to a finite number (the schema requires both);
 * last-year is optional. Occupancy is converted from percent to a 0–1 ratio.
 * Returns the ready rows and the list of departments skipped as incomplete.
 */
export function normalizeExecForm(form: Partial<ExecForm>): {
  rows: ExecRow[];
  skipped: ExecDept[];
} {
  const rows: ExecRow[] = [];
  const skipped: ExecDept[] = [];
  for (const dept of EXEC_DEPTS) {
    const cell = form[dept];
    const actual = normalizeNumber(cell?.actual ?? "");
    const budget = normalizeNumber(cell?.budget ?? "");
    const lastYear = normalizeNumber(cell?.lastYear ?? "");
    if (actual === null || budget === null) {
      // Entirely blank lines are silently ignored; a half-filled line is skipped.
      if (
        (cell?.actual ?? "").trim() !== "" ||
        (cell?.budget ?? "").trim() !== ""
      ) {
        skipped.push(dept);
      }
      continue;
    }
    rows.push({
      department: dept,
      actual: toStored(dept, actual),
      budget: toStored(dept, budget),
      lastYear: lastYear === null ? null : toStored(dept, lastYear),
    });
  }
  return { rows, skipped };
}

/** Build a form (display units) from stored RevenueSummary rows, for prefill. */
export function execRowsToForm(
  rows: {
    department: string;
    actual: number;
    budget: number;
    lastYear: number | null;
  }[],
): ExecForm {
  const form = emptyExecForm();
  for (const r of rows) {
    if (!EXEC_DEPTS.includes(r.department as ExecDept)) continue;
    const dept = r.department as ExecDept;
    form[dept] = {
      actual: numToStr(toDisplay(dept, r.actual)),
      budget: numToStr(toDisplay(dept, r.budget)),
      lastYear:
        r.lastYear === null ? "" : numToStr(toDisplay(dept, r.lastYear)),
    };
  }
  return form;
}

// ── AI extraction ────────────────────────────────────────────────────────────

/** Loose key → canonical department, built from labels + aliases. */
const ALIAS_TO_DEPT = (() => {
  const m = new Map<string, ExecDept>();
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  for (const line of EXEC_SUMMARY_LINES) {
    m.set(norm(line.dept), line.dept);
    m.set(norm(line.label), line.dept);
    for (const a of line.aliases) m.set(norm(a), line.dept);
  }
  return m;
})();

function cellToStr(v: unknown): string {
  const n = normalizeNumber(v as string | number | null);
  return n === null ? "" : numToStr(n);
}

/**
 * Coerce the AI's JSON into a partial form (DISPLAY units — occupancy stays a
 * percent, matching what the screenshot shows). Accepts either canonical enum
 * keys or readable labels/aliases, and either a `{actual,budget,lastYear}`
 * object per line or a flat `{"ADR actual": …}` shape is NOT supported — only
 * the nested object form. Unknown lines and unparseable numbers are dropped.
 */
export function coerceExecExtract(parsed: unknown): Partial<ExecForm> {
  const out: Partial<ExecForm> = {};
  if (!parsed || typeof parsed !== "object") return out;
  const normKey = (s: string) =>
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  for (const [rawKey, rawVal] of Object.entries(
    parsed as Record<string, unknown>,
  )) {
    const dept = ALIAS_TO_DEPT.get(normKey(rawKey));
    if (!dept || !rawVal || typeof rawVal !== "object") continue;
    const v = rawVal as Record<string, unknown>;
    const pick = (...keys: string[]): unknown => {
      for (const k of keys) {
        const hit = Object.keys(v).find((kk) => normKey(kk) === normKey(k));
        if (hit !== undefined) return v[hit];
      }
      return undefined;
    };
    out[dept] = {
      actual: cellToStr(pick("actual", "act", "this year", "ty")),
      budget: cellToStr(pick("budget", "bud", "target")),
      lastYear: cellToStr(
        pick("lastYear", "last year", "last_year", "ly", "prior year"),
      ),
    };
  }
  return out;
}

/** True when the extracted form has no usable (actual+budget) line. */
export function isExecExtractEmpty(form: Partial<ExecForm>): boolean {
  return normalizeExecForm(form).rows.length === 0;
}
