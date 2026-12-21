/**
 * Project Timeline — pure helpers shared by the project editor (the segmented
 * progress bar inside a project) and the Deadlines page (one bar per project).
 *
 * A project's timeline IS its ordered task checklist: each task is a phase
 * (Planning, Design, Publish…) with a deadline and a done flag. Nothing new is
 * stored — this module just turns those steps into coloured segments and filters
 * projects by a created/deadline date range. No DB and no React here, so it is
 * unit-tested in timelines.test.ts (today is always passed in, never read from
 * the clock).
 */

import type {
  MarketingProjectPriority,
  MarketingProjectStatus,
} from "@/lib/marketing-os/projects";

/** Segment colour buckets: overdue → orange, pending → yellow, done → green. */
export type TimelineState = "done" | "overdue" | "pending";

/** One ordered step of a project's timeline (a task, trimmed to what we render). */
export interface TimelineStep {
  id: string;
  title: string;
  /** YYYY-MM-DD, or null when the step has no deadline. */
  due: string | null;
  done: boolean;
  /** Names of the people in charge of this phase (0 or more). */
  assignees: string[];
}

export interface TimelineSegment extends TimelineStep {
  /** 1-based position in the timeline. */
  index: number;
  state: TimelineState;
  /** Tailwind `bg-*` class for the segment block. */
  color: string;
}

export interface TimelineSummary {
  segments: TimelineSegment[];
  total: number;
  doneCount: number;
  overdueCount: number;
  /** done / total, rounded; 0 when empty (same basis as computeAutoProgress). */
  donePct: number;
  /** The soonest not-done step that still has a deadline, if any. */
  nextDue: TimelineSegment | null;
}

/** Orange = overdue, Yellow = pending / in progress, Green = done. */
export function timelineStateColor(state: TimelineState): string {
  if (state === "done") return "bg-green-500";
  if (state === "overdue") return "bg-orange-500";
  return "bg-yellow-400";
}

/** Human label for a segment state (used in tooltips / legends). */
export function timelineStateLabel(state: TimelineState): string {
  if (state === "done") return "done";
  if (state === "overdue") return "overdue";
  return "pending";
}

/** A step is done → green; else past its deadline → orange; else yellow. */
export function timelineStepState(
  step: TimelineStep,
  today: string,
): TimelineState {
  if (step.done) return "done";
  if (step.due && step.due < today) return "overdue";
  return "pending";
}

/** Turn an ordered list of steps into coloured segments + a roll-up summary. */
export function buildTimeline(
  steps: TimelineStep[],
  today: string,
): TimelineSummary {
  const segments: TimelineSegment[] = steps.map((s, i) => {
    const state = timelineStepState(s, today);
    return { ...s, index: i + 1, state, color: timelineStateColor(state) };
  });
  const doneCount = segments.filter((s) => s.state === "done").length;
  const overdueCount = segments.filter((s) => s.state === "overdue").length;
  const nextDue =
    segments
      .filter((s): s is TimelineSegment & { due: string } => !s.done && !!s.due)
      .sort((a, b) => a.due.localeCompare(b.due) || a.index - b.index)[0] ??
    null;
  return {
    segments,
    total: segments.length,
    doneCount,
    overdueCount,
    donePct:
      segments.length === 0
        ? 0
        : Math.round((doneCount / segments.length) * 100),
    nextDue,
  };
}

// ── Project timelines (for the Deadlines page) ───────────────────────────────

/** A project + its ordered steps, as the DB read layer hands them over. */
export interface ProjectTimelineRaw {
  projectId: string;
  name: string;
  owner: string | null;
  unit: string | null;
  /** All units the project serves (match-any filtering); falls back to [unit]. */
  units?: string[];
  /** The project's assigned-team member names (for the "Assigned to" filter). */
  assignees?: string[];
  priority: MarketingProjectPriority;
  status: MarketingProjectStatus;
  /** YYYY-MM-DD the project was created. */
  createdAt: string;
  /** YYYY-MM-DD project deadline, or null. */
  due: string | null;
  steps: TimelineStep[];
}

export interface ProjectTimeline extends ProjectTimelineRaw {
  summary: TimelineSummary;
}

/** Inclusive calendar range; either end may be open (null). */
export interface DateRange {
  from: string | null; // YYYY-MM-DD
  to: string | null; // YYYY-MM-DD
}

export interface TimelineFilters extends DateRange {
  /** "ALL" or an exact owner name. */
  owner: string;
  /** "ALL" or an exact unit name (matches any of the project's units). */
  unit: string;
  /** "ALL" or an exact assigned-team member name. */
  assignee: string;
}

const DEFAULT_FILTERS: TimelineFilters = {
  owner: "ALL",
  unit: "ALL",
  assignee: "ALL",
  from: null,
  to: null,
};

/** The project's units (plural), falling back to the single `unit` for old rows. */
function unitsOf(p: ProjectTimelineRaw): string[] {
  return p.units && p.units.length > 0 ? p.units : p.unit ? [p.unit] : [];
}

function withinRange(date: string | null, range: DateRange): boolean {
  if (!date) return false;
  if (range.from && date < range.from) return false;
  if (range.to && date > range.to) return false;
  return true;
}

/**
 * A project matches the date range when EITHER its creation date OR its deadline
 * falls inside the selected range. An empty range (no from and no to) matches
 * every project.
 */
export function projectInDateRange(
  p: { createdAt: string; due: string | null },
  range: DateRange,
): boolean {
  if (!range.from && !range.to) return true;
  return withinRange(p.createdAt, range) || withinRange(p.due, range);
}

/** Order: soonest next-deadline first, undated timelines last, then by name. */
export function byNextDue(a: ProjectTimeline, b: ProjectTimeline): number {
  const an = a.summary.nextDue?.due ?? null;
  const bn = b.summary.nextDue?.due ?? null;
  if (an && bn) return an.localeCompare(bn) || a.name.localeCompare(b.name);
  if (an) return -1;
  if (bn) return 1;
  return a.name.localeCompare(b.name);
}

/** Filter projects by owner/unit/date range, attach each one's timeline summary. */
export function buildProjectTimelines(
  raw: ProjectTimelineRaw[],
  today: string,
  filters: Partial<TimelineFilters> = {},
): { timelines: ProjectTimeline[]; total: number } {
  const f: TimelineFilters = { ...DEFAULT_FILTERS, ...filters };
  const timelines = raw
    .filter(
      (p) =>
        (f.owner === "ALL" || p.owner === f.owner) &&
        (f.unit === "ALL" || unitsOf(p).includes(f.unit)) &&
        (f.assignee === "ALL" || (p.assignees ?? []).includes(f.assignee)) &&
        projectInDateRange(p, f),
    )
    .map((p) => ({ ...p, summary: buildTimeline(p.steps, today) }))
    .sort(byNextDue);
  return { timelines, total: timelines.length };
}
