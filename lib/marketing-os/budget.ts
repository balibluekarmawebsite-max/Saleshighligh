/**
 * Marketing Budget — pure model + planned-vs-actual derivation.
 *
 * Budget lines are keyed by month × business unit × channel. ACTUAL spend comes
 * from two places: ad channels (Meta / Google / OpenAI / Corporate) pull their
 * actuals straight from the Digital Ads data (AdsPerformance.spend); every other
 * channel (Influencers, Content, Events, …) uses a manually entered actual on
 * the plan line. Planned always comes from the uploaded budget.
 *
 * Everything here is pure (the selected month + trend months are passed in) so
 * it is unit-tested.
 */

export type AdsPlatformKey = "GOOGLE" | "META" | "OPENAI" | "CORPORATE";
export type BusinessUnitKey = "HOTEL" | "RESTAURANT" | "SPA";

export interface ChannelDef {
  key: string;
  label: string;
  /** The AdsPerformance platform whose spend is this channel's actual, or null. */
  adsPlatform: AdsPlatformKey | null;
}

export const BUDGET_CHANNELS: ChannelDef[] = [
  { key: "META", label: "Meta Ads", adsPlatform: "META" },
  { key: "GOOGLE", label: "Google Ads", adsPlatform: "GOOGLE" },
  { key: "OPENAI", label: "OpenAI Ads", adsPlatform: "OPENAI" },
  { key: "CORPORATE", label: "Corporate / Brand", adsPlatform: "CORPORATE" },
  { key: "INFLUENCERS", label: "Influencers", adsPlatform: null },
  { key: "CONTENT", label: "Content / Production", adsPlatform: null },
  { key: "EVENTS", label: "Events", adsPlatform: null },
  { key: "OTHER", label: "Other", adsPlatform: null },
];

export interface UnitDef {
  key: string;
  label: string;
  /** The AdsPerformance BusinessUnit mapped to this budget unit, or null. */
  businessUnit: BusinessUnitKey | null;
}

export const BUDGET_UNITS: UnitDef[] = [
  { key: "HOTELS", label: "Hotels", businessUnit: "HOTEL" },
  { key: "RESTAURANTS", label: "Restaurants", businessUnit: "RESTAURANT" },
  { key: "SPA", label: "Spa", businessUnit: "SPA" },
  { key: "WELLNESS", label: "Wellness", businessUnit: null },
  { key: "GROUP", label: "Group / Shared", businessUnit: null },
];

const CHANNEL_BY_KEY = new Map(BUDGET_CHANNELS.map((c) => [c.key, c]));
const UNIT_BY_KEY = new Map(BUDGET_UNITS.map((u) => [u.key, u]));
const CHANNEL_ORDER = new Map(BUDGET_CHANNELS.map((c, i) => [c.key, i]));
const UNIT_ORDER = new Map(BUDGET_UNITS.map((u, i) => [u.key, i]));

export function channelLabel(key: string): string {
  return CHANNEL_BY_KEY.get(key)?.label ?? key;
}
export function unitLabel(key: string): string {
  return UNIT_BY_KEY.get(key)?.label ?? key;
}
export function isAdChannel(key: string): boolean {
  return !!CHANNEL_BY_KEY.get(key)?.adsPlatform;
}
/** Budget channel key for an AdsPerformance platform (META → "META"), or null. */
export function channelKeyForPlatform(platform: string): string | null {
  return BUDGET_CHANNELS.find((c) => c.adsPlatform === platform)?.key ?? null;
}
/** Budget unit key for an AdsPerformance BusinessUnit (HOTEL → "HOTELS"). */
export function unitKeyForBusinessUnit(unit: string): string | null {
  return BUDGET_UNITS.find((u) => u.businessUnit === unit)?.key ?? null;
}

export interface BudgetPlanRow {
  id?: string;
  /** "YYYY-MM". */
  month: string;
  unit: string;
  channel: string;
  planned: number;
  /** Manual actual (non-ad channels); null = none. */
  actual: number | null;
}

export interface AdsActual {
  month: string; // "YYYY-MM"
  channel: string; // budget channel key
  unit: string; // budget unit key
  spend: number;
}

export interface BudgetLine {
  unit: string;
  channel: string;
  planned: number;
  actual: number;
  source: "ads" | "manual";
  /** planned − actual (positive = under budget). */
  variance: number;
  /** actual ÷ planned, as a percent (0 when no plan). */
  pct: number;
  over: boolean;
  /** Spend with no planned budget behind it. */
  noBudget: boolean;
}

export interface BudgetGroup {
  key: string;
  label: string;
  planned: number;
  actual: number;
  pct: number;
  over: boolean;
}

export interface BudgetTrendPoint {
  month: string;
  planned: number;
  actual: number;
}

export interface BudgetView {
  month: string;
  totalPlanned: number;
  totalActual: number;
  remaining: number;
  pacingPct: number;
  /** How much of the month's actual came from the Ads data (vs manual). */
  adsActual: number;
  byChannel: BudgetGroup[];
  byUnit: BudgetGroup[];
  lines: BudgetLine[];
  trend: BudgetTrendPoint[];
}

function pct(actual: number, planned: number): number {
  return planned > 0 ? (actual / planned) * 100 : 0;
}

// ── Input parsing (manual grid + AI import) ──────────────────────────────────

/**
 * Parse a budget amount into full rupiah. Handles "Rp 90.0 M", "90,000,000",
 * Indonesian "90.000.000", "1,5 jt", plain numbers, etc. Returns null if empty
 * or unparseable.
 */
export function parseBudgetAmount(
  raw: string | number | null | undefined,
): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  let s = raw.toString().trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/rp\.?/g, "").replace(/idr/g, "").trim();

  let mult = 1;
  const suf = s.match(/(miliar|milyar|juta|ribu|bio|jt|rb|m|k|b)\s*$/);
  if (suf) {
    const u = suf[1];
    mult =
      u === "m" || u === "jt" || u === "juta"
        ? 1_000_000
        : u === "b" || u === "bio" || u === "miliar" || u === "milyar"
          ? 1_000_000_000
          : 1_000; // k / rb / ribu
    s = s.slice(0, suf.index).trim();
  }
  s = s.replace(/\s/g, "");
  if (!s) return null;

  if (mult > 1) {
    // Small number with a unit suffix: a single , or . is the decimal point.
    s = s.replace(",", ".");
    const n = Number(s);
    return Number.isFinite(n) ? Math.round(n * mult) : null;
  }

  const lastComma = s.lastIndexOf(",");
  const lastDot = s.lastIndexOf(".");
  if (lastComma !== -1 && lastDot !== -1) {
    const decSep = lastComma > lastDot ? "," : ".";
    const thouSep = decSep === "," ? "." : ",";
    s = s.split(thouSep).join("").replace(decSep, ".");
  } else if (lastComma !== -1) {
    const after = s.length - lastComma - 1;
    s = after <= 2 ? s.replace(",", ".") : s.split(",").join("");
  } else if (lastDot !== -1) {
    const dots = (s.match(/\./g) ?? []).length;
    const after = s.length - lastDot - 1;
    if (dots > 1 || after === 3) s = s.split(".").join("");
  }
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n) : null;
}

/** Map a free-text channel name to a budget channel key (defaults to OTHER). */
export function resolveChannelKey(raw: string): string | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  const byKey = BUDGET_CHANNELS.find((c) => c.key.toLowerCase() === s);
  if (byKey) return byKey.key;
  const rules: [RegExp, string][] = [
    [/meta|facebook|instagram|\bfb\b|\big\b/, "META"],
    [/google|adwords|\bgads\b|search|youtube|\byt\b/, "GOOGLE"],
    [/openai|chatgpt|gpt/, "OPENAI"],
    [/corporate|brand/, "CORPORATE"],
    [/influenc|\bkol\b|creator/, "INFLUENCERS"],
    [/content|production|produksi|video|photo|shoot/, "CONTENT"],
    [/event|activation|launch/, "EVENTS"],
  ];
  for (const [re, key] of rules) if (re.test(s)) return key;
  return "OTHER";
}

/** Map a free-text unit name to a budget unit key (defaults to GROUP). */
export function resolveUnitKey(raw: string): string | null {
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  const byKey = BUDGET_UNITS.find((u) => u.key.toLowerCase() === s);
  if (byKey) return byKey.key;
  const rules: [RegExp, string][] = [
    [/hotel|room|stay|villa|dijiwa/, "HOTELS"],
    [
      /resto|restaurant|f&b|fnb|dining|food|bketo|botanist|hiiragi/,
      "RESTAURANTS",
    ],
    [/spa|mudara|flying bamboo|heiwa/, "SPA"],
    [/wellness|yoga|retreat/, "WELLNESS"],
    [/group|shared|\ball\b|\bhq\b/, "GROUP"],
  ];
  for (const [re, key] of rules) if (re.test(s)) return key;
  return "GROUP";
}

export interface BudgetPlanDraft {
  unit: string;
  channel: string;
  planned: number;
  actual: number | null;
}

/** Coerce a loose array (AI output / pasted rows) into clean plan drafts. */
export function coerceBudgetDraftList(arr: unknown): BudgetPlanDraft[] {
  if (!Array.isArray(arr)) return [];
  const byKey = new Map<string, BudgetPlanDraft>();
  for (const row of arr) {
    if (!row || typeof row !== "object") continue;
    const r = row as Record<string, unknown>;
    const channel = resolveChannelKey(String(r.channel ?? r.platform ?? ""));
    if (!channel) continue;
    const unit =
      resolveUnitKey(String(r.unit ?? r.property ?? "GROUP")) ?? "GROUP";
    const planned = parseBudgetAmount(
      (r.planned ?? r.budget ?? r.plan ?? null) as string | number | null,
    );
    if (planned === null) continue;
    const actual = parseBudgetAmount(
      (r.actual ?? r.spent ?? r.spend ?? null) as string | number | null,
    );
    // Last row wins for a duplicate unit×channel.
    byKey.set(`${unit}|${channel}`, { unit, channel, planned, actual });
  }
  return Array.from(byKey.values());
}

/** The `n` months ending at `endMonth` (inclusive), ascending "YYYY-MM". */
export function recentMonths(endMonth: string, n: number): string[] {
  const [y, m] = endMonth.split("-").map(Number);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1 - i, 1));
    out.push(
      `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`,
    );
  }
  return out;
}

export function buildBudgetView(
  plans: BudgetPlanRow[],
  ads: AdsActual[],
  month: string,
  trendMonths: string[],
): BudgetView {
  const adsIndex = new Map<string, number>();
  for (const a of ads) {
    const k = `${a.month}|${a.channel}|${a.unit}`;
    adsIndex.set(k, (adsIndex.get(k) ?? 0) + a.spend);
  }
  const adsAt = (m: string, c: string, u: string) =>
    adsIndex.get(`${m}|${c}|${u}`) ?? 0;

  // ── Selected-month comparison lines (union of planned + ad-actual keys) ──
  const monthPlans = plans.filter((p) => p.month === month);
  const monthAds = ads.filter((a) => a.month === month);
  const keys = new Set<string>();
  for (const p of monthPlans) keys.add(`${p.unit}|${p.channel}`);
  for (const a of monthAds) keys.add(`${a.unit}|${a.channel}`);

  const lines: BudgetLine[] = [];
  for (const k of keys) {
    const [unit, channel] = k.split("|") as [string, string];
    const plan = monthPlans.find(
      (p) => p.unit === unit && p.channel === channel,
    );
    const planned = plan?.planned ?? 0;
    const ad = isAdChannel(channel);
    const actual = ad ? adsAt(month, channel, unit) : (plan?.actual ?? 0);
    lines.push({
      unit,
      channel,
      planned,
      actual,
      source: ad ? "ads" : "manual",
      variance: planned - actual,
      pct: pct(actual, planned),
      over: actual > planned,
      noBudget: planned === 0 && actual > 0,
    });
  }
  lines.sort(
    (a, b) =>
      (UNIT_ORDER.get(a.unit) ?? 99) - (UNIT_ORDER.get(b.unit) ?? 99) ||
      (CHANNEL_ORDER.get(a.channel) ?? 99) -
        (CHANNEL_ORDER.get(b.channel) ?? 99),
  );

  const groupBy = (
    pick: (l: BudgetLine) => string,
    label: (k: string) => string,
    order: Map<string, number>,
  ): BudgetGroup[] => {
    const map = new Map<string, { planned: number; actual: number }>();
    for (const l of lines) {
      const key = pick(l);
      const g = map.get(key) ?? { planned: 0, actual: 0 };
      g.planned += l.planned;
      g.actual += l.actual;
      map.set(key, g);
    }
    return Array.from(map.entries())
      .map(([key, g]) => ({
        key,
        label: label(key),
        planned: g.planned,
        actual: g.actual,
        pct: pct(g.actual, g.planned),
        over: g.actual > g.planned,
      }))
      .sort((a, b) => (order.get(a.key) ?? 99) - (order.get(b.key) ?? 99));
  };

  const byChannel = groupBy((l) => l.channel, channelLabel, CHANNEL_ORDER);
  const byUnit = groupBy((l) => l.unit, unitLabel, UNIT_ORDER);

  const totalPlanned = lines.reduce((s, l) => s + l.planned, 0);
  const totalActual = lines.reduce((s, l) => s + l.actual, 0);
  const adsActual = monthAds.reduce((s, a) => s + a.spend, 0);

  // ── Trend across the given months ──
  const trend: BudgetTrendPoint[] = trendMonths.map((m) => {
    const mp = plans.filter((p) => p.month === m);
    const planned = mp.reduce((s, p) => s + p.planned, 0);
    const adsTotal = ads
      .filter((a) => a.month === m)
      .reduce((s, a) => s + a.spend, 0);
    const manual = mp
      .filter((p) => !isAdChannel(p.channel))
      .reduce((s, p) => s + (p.actual ?? 0), 0);
    return { month: m, planned, actual: adsTotal + manual };
  });

  return {
    month,
    totalPlanned,
    totalActual,
    remaining: totalPlanned - totalActual,
    pacingPct: pct(totalActual, totalPlanned),
    adsActual,
    byChannel,
    byUnit,
    lines,
    trend,
  };
}
