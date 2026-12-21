/**
 * Project Database — pure helpers shared by the board/table UI, the AI importer
 * and the server actions. No DB and no React here. Priority and status are fixed
 * enums; `stage` is free text with a suggested ordered pipeline so teams can
 * rename or add stages (Notion-style custom statuses).
 */

import { isValidYmd, parseLooseDate } from "@/lib/marketing-os/calendar";

export const MARKETING_PROJECT_PRIORITIES = ["HIGH", "MEDIUM", "LOW"] as const;
export type MarketingProjectPriority =
  (typeof MARKETING_PROJECT_PRIORITIES)[number];

export const MARKETING_PROJECT_STATUSES = [
  "ON_TRACK",
  "AT_RISK",
  "BLOCKED",
  "DONE",
] as const;
export type MarketingProjectStatus =
  (typeof MARKETING_PROJECT_STATUSES)[number];

/** Suggested pipeline, in order. Teams may use other stage strings too. */
export const PROJECT_STAGES = [
  "Brief",
  "Concept",
  "Approval",
  "Design",
  "Copy",
  "Review",
  "Revisions",
  "Scheduling",
  "Live",
  "Reporting",
  "Closed",
] as const;

/** Suggested units (properties + outlets). Teams may use other unit strings too. */
export const PROJECT_UNITS = [
  "Blue Karma Ubud",
  "Blue Karma Seminyak",
  "Blue Karma Village",
  "Botanist",
  "Hiiragi",
  "BKeto",
  "Flying Bamboo Spa",
  "Heiwa Spa",
  "Mudara Spa",
  "BK Wellness Ubud",
  "BK Wellness Umalas",
] as const;

/** Progress bar colour: <50% yellow, 50–79% orange, 80%+ green. */
export function progressColor(pct: number): string {
  if (pct >= 80) return "bg-green-500";
  if (pct >= 50) return "bg-orange-400";
  return "bg-yellow-400";
}

export interface ChipMeta<T extends string> {
  value: T;
  label: string;
  chip: string;
}

export const PRIORITY_META: ChipMeta<MarketingProjectPriority>[] = [
  {
    value: "HIGH",
    label: "High",
    chip: "bg-variance-negative/10 text-variance-negative",
  },
  {
    value: "MEDIUM",
    label: "Medium",
    chip: "bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]",
  },
  { value: "LOW", label: "Low", chip: "bg-secondary text-muted-foreground" },
];

export const STATUS_META: ChipMeta<MarketingProjectStatus>[] = [
  {
    value: "ON_TRACK",
    label: "On track",
    chip: "bg-variance-positive/10 text-variance-positive",
  },
  {
    value: "AT_RISK",
    label: "At risk",
    chip: "bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]",
  },
  {
    value: "BLOCKED",
    label: "Blocked",
    chip: "bg-variance-negative/10 text-variance-negative",
  },
  { value: "DONE", label: "Done", chip: "bg-secondary text-muted-foreground" },
];

const PRIORITY_BY_VALUE = new Map(PRIORITY_META.map((m) => [m.value, m]));
const STATUS_BY_VALUE = new Map(STATUS_META.map((m) => [m.value, m]));
export function priorityMeta(
  p: MarketingProjectPriority,
): ChipMeta<MarketingProjectPriority> {
  return PRIORITY_BY_VALUE.get(p) ?? PRIORITY_META[1]!;
}
export function statusMeta(
  s: MarketingProjectStatus,
): ChipMeta<MarketingProjectStatus> {
  return STATUS_BY_VALUE.get(s) ?? STATUS_META[0]!;
}

export interface ProjectDraft {
  name: string;
  /** Primary unit = `units[0]` (kept in sync for grouping + legacy readers). */
  unit: string | null;
  /** All units this project serves (0 or more). */
  units: string[];
  owner: string | null;
  priority: MarketingProjectPriority;
  stage: string;
  status: MarketingProjectStatus;
  progress: number; // 0-100
  autoProgress: boolean;
  /** User ids of the assigned team (emailed on creation). */
  assigneeIds: string[];
  due: string | null; // YYYY-MM-DD
  notes: string | null;
}

/** An assignable team member (a user with Marketing OS access). */
export interface MarketingTeamMember {
  id: string;
  name: string;
  email: string;
}
export interface MarketingProjectRow extends ProjectDraft {
  id: string;
  /** Checklist roll-up for the card badges. */
  taskCount: number;
  doneCount: number;
  /** Lifecycle (ISO) — set when archived / in the recycle bin. */
  archivedAt: string | null;
  archivedBy: string | null;
  deletedAt: string | null;
  deletedBy: string | null;
}

export interface ProjectTaskRow {
  id: string;
  title: string;
  done: boolean;
  /** Names of the people in charge of this phase (0 or more). */
  assignees: string[];
  due: string | null;
}

export interface ProjectAttachmentRow {
  id: string;
  kind: "FILE" | "LINK";
  url: string;
  name: string;
  mime: string | null;
}
export interface ProjectCommentRow {
  id: string;
  author: string;
  body: string;
  createdAt: string; // ISO
  attachments: ProjectAttachmentRow[];
}
export interface ProjectThread {
  comments: ProjectCommentRow[];
  /** Project-level attachments (not tied to a comment). */
  attachments: ProjectAttachmentRow[];
}
export interface TaskDraft {
  title: string;
  /** People in charge of this phase — cleaned, de-duplicated, order kept. */
  assignees: string[];
  due: string | null;
}

/**
 * The people on a phase. Prefers the multi-value `assignees`; falls back to the
 * legacy single `assignee` column for rows written before multi-assignee. Always
 * trimmed, non-empty, de-duplicated (case-insensitively), order preserved.
 */
export function taskAssignees(t: {
  assignees?: string[] | null;
  assignee?: string | null;
}): string[] {
  const raw =
    t.assignees && t.assignees.length > 0
      ? t.assignees
      : t.assignee
        ? [t.assignee]
        : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of raw) {
    const clean = String(name ?? "").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

/** Progress from a task checklist: done / total, rounded; 0 when there are none. */
export function computeAutoProgress(tasks: { done: boolean }[]): number {
  if (tasks.length === 0) return 0;
  return Math.round((tasks.filter((t) => t.done).length / tasks.length) * 100);
}

/** Validate + clean one task; null when it has no title. */
export function normalizeTaskDraft(raw: {
  title?: unknown;
  assignees?: unknown;
  assignee?: unknown;
  due?: unknown;
}): TaskDraft | null {
  const title = String(raw.title ?? "").trim();
  if (!title) return null;
  const dueRaw = String(raw.due ?? "").trim();
  const assigneesRaw = Array.isArray(raw.assignees)
    ? (raw.assignees as unknown[])
    : raw.assignee != null
      ? [raw.assignee]
      : [];
  return {
    title,
    assignees: taskAssignees({ assignees: assigneesRaw.map((a) => String(a)) }),
    due: dueRaw && isValidYmd(dueRaw) ? dueRaw : null,
  };
}

const norm = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "");
const str = (v: unknown): string | null => {
  const s = String(v ?? "").trim();
  return s || null;
};

/**
 * Clean a list of units: trim, drop empties, de-duplicate case-insensitively
 * (keeping the first spelling), order preserved. Accepts an array, or falls back
 * to a single `unit` value for back-compat with older single-unit callers.
 */
export function cleanUnits(raw: unknown, fallback?: unknown): string[] {
  const arr = Array.isArray(raw)
    ? raw
    : fallback != null && String(fallback).trim() !== ""
      ? [fallback]
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of arr) {
    const clean = String(v ?? "").trim();
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

/** Comma-joined label of a project's units (falls back to the single `unit`). */
export function projectUnitsLabel(p: {
  units?: string[] | null;
  unit?: string | null;
}): string {
  const u = p.units && p.units.length > 0 ? p.units : p.unit ? [p.unit] : [];
  return u.join(", ");
}

export function resolvePriority(raw: string): MarketingProjectPriority {
  const n = norm(raw);
  if (n === "high" || n === "urgent" || n === "p1") return "HIGH";
  if (n === "low" || n === "p3") return "LOW";
  return "MEDIUM";
}

export function resolveStatus(raw: string): MarketingProjectStatus {
  const n = norm(raw);
  if (["ontrack", "ingood", "good", "green"].includes(n)) return "ON_TRACK";
  if (["atrisk", "risk", "amber", "yellow", "warning"].includes(n))
    return "AT_RISK";
  if (["blocked", "stuck", "red", "onhold"].includes(n)) return "BLOCKED";
  if (["done", "complete", "completed", "finished"].includes(n)) return "DONE";
  return "ON_TRACK";
}

/** Match a loose stage to the canonical pipeline, else keep the (title-cased) custom one. */
export function resolveStage(raw: string): string {
  const s = raw.trim();
  if (!s) return "Brief";
  const found = PROJECT_STAGES.find((st) => norm(st) === norm(s));
  if (found) return found;
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function clampProgress(v: unknown): number {
  let n = Math.round(Number(v));
  if (!Number.isFinite(n)) n = 0;
  return Math.max(0, Math.min(100, n));
}

/** Validate + clean one project; null when unusable (no name). */
export function normalizeProjectDraft(raw: {
  name?: unknown;
  unit?: unknown;
  units?: unknown;
  owner?: unknown;
  priority?: unknown;
  stage?: unknown;
  status?: unknown;
  progress?: unknown;
  autoProgress?: unknown;
  assigneeIds?: unknown;
  due?: unknown;
  notes?: unknown;
}): ProjectDraft | null {
  const name = String(raw.name ?? "").trim();
  if (!name) return null;
  const dueRaw = String(raw.due ?? "").trim();
  const due = dueRaw && isValidYmd(dueRaw) ? dueRaw : null;
  // A project may serve several units; `unit` mirrors the first for grouping.
  const units = cleanUnits(raw.units, raw.unit);
  return {
    name,
    unit: units[0] ?? null,
    units,
    owner: str(raw.owner),
    priority: resolvePriority(String(raw.priority ?? "")),
    stage: resolveStage(String(raw.stage ?? "")),
    status: resolveStatus(String(raw.status ?? "")),
    progress: clampProgress(raw.progress),
    autoProgress: Boolean(raw.autoProgress),
    assigneeIds: Array.isArray(raw.assigneeIds)
      ? raw.assigneeIds.filter((x): x is string => typeof x === "string")
      : [],
    due,
    notes: str(raw.notes),
  };
}

/** Coerce the AI's JSON (array or {projects:[…]}) into clean drafts. */
export function coerceProjectList(
  parsed: unknown,
  refYear: number,
): ProjectDraft[] {
  const arr = Array.isArray(parsed)
    ? parsed
    : parsed &&
        typeof parsed === "object" &&
        Array.isArray((parsed as { projects?: unknown }).projects)
      ? (parsed as { projects: unknown[] }).projects
      : [];
  const out: ProjectDraft[] = [];
  for (const item of arr) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const dueRaw = String(o.due ?? o.deadline ?? o.dueDate ?? "").trim();
    const due = dueRaw ? parseLooseDate(dueRaw, refYear) : null;
    const draft = normalizeProjectDraft({
      name: o.name ?? o.project ?? o.title,
      unit: o.unit ?? o.property,
      units: o.units ?? o.properties,
      owner: o.owner ?? o.assignee ?? o.lead,
      priority: o.priority,
      stage: o.stage ?? o.phase,
      status: o.status ?? o.health,
      progress: o.progress ?? o.percent ?? o.completion,
      due,
      notes: o.notes ?? o.note,
    });
    if (draft) out.push(draft);
  }
  return out;
}

// ── Board grouping ───────────────────────────────────────────────────────────

export type GroupField = "status" | "stage" | "priority" | "owner" | "unit";
export const GROUP_FIELDS: { value: GroupField; label: string }[] = [
  { value: "status", label: "Status" },
  { value: "stage", label: "Stage" },
  { value: "priority", label: "Priority" },
  { value: "owner", label: "Owner" },
  { value: "unit", label: "Unit" },
];

export interface BoardColumn {
  /** The field value a card dropped here is set to ("" = clear owner/unit). */
  key: string;
  label: string;
  chip?: string;
  /** Whether a card can be dropped here (enum/stage/known value). */
  droppable: boolean;
  items: MarketingProjectRow[];
}

export function groupColumns(
  projects: MarketingProjectRow[],
  field: GroupField,
): BoardColumn[] {
  if (field === "status") {
    return STATUS_META.map((m) => ({
      key: m.value,
      label: m.label,
      chip: m.chip,
      droppable: true,
      items: projects.filter((p) => p.status === m.value),
    }));
  }
  if (field === "priority") {
    return PRIORITY_META.map((m) => ({
      key: m.value,
      label: m.label,
      chip: m.chip,
      droppable: true,
      items: projects.filter((p) => p.priority === m.value),
    }));
  }
  if (field === "stage") {
    const present = projects.map((p) => p.stage);
    const extras = Array.from(new Set(present))
      .filter((s) => !(PROJECT_STAGES as readonly string[]).includes(s))
      .sort((a, b) => a.localeCompare(b));
    return [...PROJECT_STAGES, ...extras].map((s) => ({
      key: s,
      label: s,
      droppable: true,
      items: projects.filter((p) => p.stage === s),
    }));
  }
  // owner / unit — distinct present values, plus an "Unassigned" column.
  const get = (p: MarketingProjectRow) =>
    (field === "owner" ? p.owner : p.unit) ?? "";
  const values = Array.from(new Set(projects.map(get).filter(Boolean))).sort(
    (a, b) => a.localeCompare(b),
  );
  const cols: BoardColumn[] = values.map((v) => ({
    key: v,
    label: v,
    droppable: true,
    items: projects.filter((p) => get(p) === v),
  }));
  const none = projects.filter((p) => !get(p));
  if (none.length)
    cols.push({ key: "", label: "Unassigned", droppable: true, items: none });
  return cols;
}

/** Order used by the table + within board columns: due soonest first, undated last. */
export function byDue(a: MarketingProjectRow, b: MarketingProjectRow): number {
  if (a.due && b.due)
    return a.due.localeCompare(b.due) || a.name.localeCompare(b.name);
  if (a.due) return -1;
  if (b.due) return 1;
  return a.name.localeCompare(b.name);
}
