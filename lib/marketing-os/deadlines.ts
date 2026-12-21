/**
 * Deadlines & Follow-ups — pure derivation over the live Project Database.
 *
 * This view is a LENS, not a separate dataset: every project with a due date
 * and every open task with a due date rolls up into time buckets relative to
 * "today", and projects whose status is BLOCKED / AT_RISK surface as the
 * "waiting on someone" follow-ups. Nothing is entered here — it is all derived
 * from `marketing_projects` + `project_tasks`.
 *
 * Everything in this module is pure (today is passed in, never read from the
 * clock) so it is unit-tested in deadlines.test.ts.
 */

import type {
  MarketingProjectPriority,
  MarketingProjectStatus,
} from "@/lib/marketing-os/projects";

export type DeadlineKind = "project" | "task";
export type DeadlineBucketKey = "overdue" | "today" | "week" | "later";
export type WaitingStatus = "AT_RISK" | "BLOCKED";

/** One flattened, server-provided work item (a project OR one of its tasks). */
export interface RawDeadline {
  /** Stable React key: the project id, or `task:<taskId>`. */
  key: string;
  kind: DeadlineKind;
  /** Task id when kind === "task" (for tick-to-complete), else null. */
  taskId: string | null;
  title: string;
  projectId: string;
  projectName: string;
  unit: string | null;
  /** All units the project serves (match-any filtering); falls back to [unit]. */
  units?: string[];
  owner: string | null;
  /** The project's assigned-team member names (for the "Assigned to" filter). */
  assignees?: string[];
  priority: MarketingProjectPriority;
  status: MarketingProjectStatus;
  /** YYYY-MM-DD, or null when the item has no due date. */
  due: string | null;
  done: boolean;
  /** Project's last-updated date (YYYY-MM-DD); null for tasks. */
  since: string | null;
}

/** A dated, open item resolved against today. */
export interface DeadlineItem extends RawDeadline {
  due: string;
  days: number;
  rel: string;
  bucket: DeadlineBucketKey;
}

export interface DeadlineBucket {
  key: DeadlineBucketKey;
  label: string;
  items: DeadlineItem[];
}

export interface WaitingItem {
  projectId: string;
  projectName: string;
  owner: string | null;
  unit: string | null;
  status: WaitingStatus;
  /** YYYY-MM-DD the project entered/updated this state. */
  since: string;
}

export interface DeadlineFilters {
  /** "ALL" or an exact owner name. */
  owner: string;
  /** "ALL" or an exact unit name (matches any of the project's units). */
  unit: string;
  /** "ALL" or an exact assigned-team member name. */
  assignee: string;
}

export interface DeadlineCounts {
  overdue: number;
  today: number;
  week: number;
  later: number;
  total: number;
  waiting: number;
}

export interface DeadlineView {
  today: string;
  filters: DeadlineFilters;
  /** Flat, filtered, dated items sorted soonest-first (for custom grouping). */
  items: DeadlineItem[];
  /** The same items grouped into the four time buckets, in order. */
  buckets: DeadlineBucket[];
  waiting: WaitingItem[];
  counts: DeadlineCounts;
  /** Distinct owners / units / assignees across all open items, for the filter dropdowns. */
  owners: string[];
  units: string[];
  assignees: string[];
}

export const BUCKET_LABEL: Record<DeadlineBucketKey, string> = {
  overdue: "Overdue",
  today: "Due today",
  week: "Next 7 days",
  later: "Later",
};

export const BUCKET_ORDER: DeadlineBucketKey[] = [
  "overdue",
  "today",
  "week",
  "later",
];

const DEFAULT_FILTERS: DeadlineFilters = {
  owner: "ALL",
  unit: "ALL",
  assignee: "ALL",
};

/** The item's units (plural), falling back to the single `unit` for old rows. */
function unitsOf(r: RawDeadline): string[] {
  return r.units && r.units.length > 0 ? r.units : r.unit ? [r.unit] : [];
}

function utc(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

/** Whole days from `from` to `to` (negative = `to` is in the past). */
export function daysBetween(fromISO: string, toISO: string): number {
  return Math.round((utc(toISO) - utc(fromISO)) / 86_400_000);
}

export function relativeLabel(days: number): string {
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  return days < 0 ? `${-days} days ago` : `in ${days} days`;
}

export function bucketOf(days: number): DeadlineBucketKey {
  if (days < 0) return "overdue";
  if (days === 0) return "today";
  if (days <= 7) return "week";
  return "later";
}

/** Distinct, sorted, non-empty strings. */
function facet(values: (string | null)[]): string[] {
  return Array.from(
    new Set(values.filter((v): v is string => !!v && v.trim() !== "")),
  ).sort((a, b) => a.localeCompare(b));
}

/** Group a flat, already-sorted item list into the four ordered time buckets. */
export function groupByBucket(items: DeadlineItem[]): DeadlineBucket[] {
  return BUCKET_ORDER.map((key) => ({
    key,
    label: BUCKET_LABEL[key],
    items: items.filter((i) => i.bucket === key),
  }));
}

/**
 * Derive the whole Deadlines view from the raw work items + today + filters.
 * Open = not done and the project isn't DONE. Dated open items become the
 * time-bucketed deadlines; BLOCKED / AT_RISK projects become the follow-ups.
 */
export function buildDeadlineView(
  raw: RawDeadline[],
  today: string,
  filters: Partial<DeadlineFilters> = {},
): DeadlineView {
  const f: DeadlineFilters = { ...DEFAULT_FILTERS, ...filters };

  // Facets are drawn from every open item (dated or not) so the dropdowns stay
  // stable no matter which filter is active.
  const open = raw.filter((r) => !r.done && r.status !== "DONE");
  const owners = facet(open.map((r) => r.owner));
  const units = facet(open.flatMap((r) => unitsOf(r)));
  const assignees = facet(open.flatMap((r) => r.assignees ?? []));

  const matches = (r: RawDeadline) =>
    (f.owner === "ALL" || r.owner === f.owner) &&
    (f.unit === "ALL" || unitsOf(r).includes(f.unit)) &&
    (f.assignee === "ALL" || (r.assignees ?? []).includes(f.assignee));

  const items: DeadlineItem[] = open
    .filter((r): r is RawDeadline & { due: string } => !!r.due && matches(r))
    .map((r) => {
      const days = daysBetween(today, r.due);
      return { ...r, days, rel: relativeLabel(days), bucket: bucketOf(days) };
    })
    .sort(
      (a, b) => a.days - b.days || a.projectName.localeCompare(b.projectName),
    );

  const waiting: WaitingItem[] = raw
    .filter(
      (r) =>
        r.kind === "project" &&
        (r.status === "AT_RISK" || r.status === "BLOCKED") &&
        matches(r),
    )
    .map((r) => ({
      projectId: r.projectId,
      projectName: r.projectName,
      owner: r.owner,
      unit: r.unit,
      status: r.status as WaitingStatus,
      since: r.since ?? r.due ?? "",
    }))
    .sort((a, b) =>
      a.status !== b.status
        ? a.status === "BLOCKED"
          ? -1
          : 1
        : a.projectName.localeCompare(b.projectName),
    );

  const buckets = groupByBucket(items);
  const counts: DeadlineCounts = {
    overdue: buckets[0]!.items.length,
    today: buckets[1]!.items.length,
    week: buckets[2]!.items.length,
    later: buckets[3]!.items.length,
    total: items.length,
    waiting: waiting.length,
  };

  return {
    today,
    filters: f,
    items,
    buckets,
    waiting,
    counts,
    owners,
    units,
    assignees,
  };
}
