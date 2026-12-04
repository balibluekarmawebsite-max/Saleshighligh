/**
 * Content Pipeline — pure model + helpers for the editorial Kanban.
 *
 * One card per post moving Idea → In Progress → Review → Scheduled → Published.
 * Stage / platform / format are app-level string keys so the board, the DB and
 * the AI importer all agree. Everything here is pure and unit-tested.
 */

export interface ContentStageDef {
  key: string;
  label: string;
}

export const CONTENT_STAGES: ContentStageDef[] = [
  { key: "IDEA", label: "Idea" },
  { key: "IN_PROGRESS", label: "In Progress" },
  { key: "REVIEW", label: "Review" },
  { key: "SCHEDULED", label: "Scheduled" },
  { key: "PUBLISHED", label: "Published" },
];
export const CONTENT_STAGE_KEYS = CONTENT_STAGES.map((s) => s.key);

export interface PlatformDef {
  key: string;
  label: string;
  chip: string;
}

export const CONTENT_PLATFORMS: PlatformDef[] = [
  {
    key: "Instagram",
    label: "Instagram",
    chip: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  },
  {
    key: "Facebook",
    label: "Facebook",
    chip: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  },
  { key: "TikTok", label: "TikTok", chip: "bg-secondary text-foreground" },
  {
    key: "YouTube",
    label: "YouTube",
    chip: "bg-variance-negative/10 text-variance-negative",
  },
  { key: "Blog", label: "Blog", chip: "bg-brand-teal/15 text-brand-teal" },
  { key: "Other", label: "Other", chip: "bg-secondary text-muted-foreground" },
];

export const CONTENT_FORMATS = [
  "Reel",
  "Carousel",
  "Story",
  "Post",
  "Short",
  "Video",
  "Blog",
  "Photo set",
];

const STAGE_BY_KEY = new Map(CONTENT_STAGES.map((s) => [s.key, s]));
const PLATFORM_BY_KEY = new Map(CONTENT_PLATFORMS.map((p) => [p.key, p]));

export function stageLabel(key: string): string {
  return STAGE_BY_KEY.get(key)?.label ?? key;
}
export function platformMeta(key: string): PlatformDef {
  return (
    PLATFORM_BY_KEY.get(key) ?? CONTENT_PLATFORMS[CONTENT_PLATFORMS.length - 1]!
  );
}

/** Map free text to a stage key (defaults to IDEA). */
export function resolveStage(raw: string): string {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, " ");
  if (!s) return "IDEA";
  const exact = CONTENT_STAGES.find(
    (st) =>
      st.key.toLowerCase().replace(/_/g, " ") === s ||
      st.label.toLowerCase() === s,
  );
  if (exact) return exact.key;
  if (/publish|live|posted|done|complete/.test(s)) return "PUBLISHED";
  if (/schedul|queue|planned|ready/.test(s)) return "SCHEDULED";
  if (/review|approv|feedback|check/.test(s)) return "REVIEW";
  if (/progress|wip|doing|draft|produc|writing|editing|shoot/.test(s))
    return "IN_PROGRESS";
  if (/idea|backlog|concept|brief/.test(s)) return "IDEA";
  return "IDEA";
}

/** Map free text to a platform key (defaults to Other). */
export function resolvePlatform(raw: string): string {
  const s = raw.trim().toLowerCase();
  if (!s) return "Other";
  const exact = CONTENT_PLATFORMS.find((p) => p.key.toLowerCase() === s);
  if (exact) return exact.key;
  if (/insta|\big\b|reel|story/.test(s)) return "Instagram";
  if (/face|\bfb\b|meta/.test(s)) return "Facebook";
  if (/tiktok|\btt\b/.test(s)) return "TikTok";
  if (/youtube|\byt\b|short/.test(s)) return "YouTube";
  if (/blog|article|web|seo/.test(s)) return "Blog";
  return "Other";
}

export interface ContentItemRow {
  id: string;
  title: string;
  platform: string;
  unit: string | null;
  owner: string | null;
  stage: string;
  format: string | null;
  publishDate: string | null; // YYYY-MM-DD
  caption: string | null;
  link: string | null;
}

export interface ContentDraft {
  title: string;
  platform: string;
  unit: string | null;
  owner: string | null;
  stage: string;
  format: string | null;
  publishDate: string | null;
  caption: string | null;
  link: string | null;
}

function str(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s : null;
}

function isoDate(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

export function normalizeContentDraft(raw: {
  title?: unknown;
  platform?: unknown;
  unit?: unknown;
  owner?: unknown;
  stage?: unknown;
  format?: unknown;
  publishDate?: unknown;
  caption?: unknown;
  link?: unknown;
}): ContentDraft | null {
  const title = str(raw.title);
  if (!title) return null;
  return {
    title,
    platform: resolvePlatform(String(raw.platform ?? "")),
    unit: str(raw.unit),
    owner: str(raw.owner),
    stage: raw.stage ? resolveStage(String(raw.stage)) : "IDEA",
    format: str(raw.format),
    publishDate: isoDate(raw.publishDate),
    caption: str(raw.caption),
    link: str(raw.link),
  };
}

export function coerceContentList(arr: unknown): ContentDraft[] {
  if (!Array.isArray(arr)) return [];
  const out: ContentDraft[] = [];
  for (const row of arr) {
    if (!row || typeof row !== "object") continue;
    const d = normalizeContentDraft(row as Record<string, unknown>);
    if (d) out.push(d);
  }
  return out;
}

export interface ContentColumn {
  key: string;
  label: string;
  items: ContentItemRow[];
}

/** Group items into the five stage columns, in order. */
export function groupByStage(items: ContentItemRow[]): ContentColumn[] {
  return CONTENT_STAGES.map((s) => ({
    key: s.key,
    label: s.label,
    items: items
      .filter((i) => i.stage === s.key)
      .sort(
        (a, b) =>
          (a.publishDate ?? "9999").localeCompare(b.publishDate ?? "9999") ||
          a.title.localeCompare(b.title),
      ),
  }));
}

export interface ContentFilters {
  platform: string; // "ALL" or a platform key
  unit: string; // "ALL" or a unit
  owner: string; // "ALL" or an owner
}

export function filterContent(
  items: ContentItemRow[],
  f: Partial<ContentFilters>,
): ContentItemRow[] {
  return items.filter(
    (i) =>
      (!f.platform || f.platform === "ALL" || i.platform === f.platform) &&
      (!f.unit || f.unit === "ALL" || i.unit === f.unit) &&
      (!f.owner || f.owner === "ALL" || i.owner === f.owner),
  );
}

export function contentFacets(items: ContentItemRow[]): {
  units: string[];
  owners: string[];
} {
  const uniq = (vals: (string | null)[]) =>
    Array.from(new Set(vals.filter((v): v is string => !!v))).sort((a, b) =>
      a.localeCompare(b),
    );
  return {
    units: uniq(items.map((i) => i.unit)),
    owners: uniq(items.map((i) => i.owner)),
  };
}

export function isValidStage(key: string): boolean {
  return CONTENT_STAGE_KEYS.includes(key);
}
