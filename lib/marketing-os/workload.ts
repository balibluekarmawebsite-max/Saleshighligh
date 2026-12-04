/**
 * Team Workload — pure derivation over the live Project Database + roster.
 *
 * Effort is measured in weighted "load points": each open task counts for its
 * parent project's priority (High = 3, Medium = 2, Low = 1), the same
 * points-based effort model ClickUp / Asana workload views use when there are
 * no hour estimates. Each person has a weekly capacity (points); utilisation =
 * load ÷ capacity, and anyone over 100% is over-allocated. Project ownership is
 * shown as context (projects owned / involved) but carries no load — load is
 * the work a person actually executes.
 *
 * Everything here is pure (today is passed in) so it is unit-tested.
 */

import { daysBetween } from "@/lib/marketing-os/deadlines";
import type { MarketingProjectPriority } from "@/lib/marketing-os/projects";

export const PRIORITY_WEIGHT: Record<MarketingProjectPriority, number> = {
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

/** Default weekly capacity (points) for a person with no saved override. */
export const DEFAULT_CAPACITY = 12;

export type LoadAtomKind = "task" | "project";
export type WorkloadTone = "over" | "warn" | "ok";

/** One unit of work attributed to a person (a task), or a project they own. */
export interface LoadAtom {
  /** Assignee (task) or owner (project); null = unassigned. */
  person: string | null;
  kind: LoadAtomKind;
  /** Load points: priority weight for a task, 0 for a project (context only). */
  weight: number;
  projectId: string;
  projectName: string;
  /** Task title, or the project name for a project atom. */
  title: string;
  unit: string | null;
  due: string | null;
  priority: MarketingProjectPriority;
}

export interface TeamMemberInput {
  name: string;
  role: string | null;
  capacity: number;
  active: boolean;
}

export interface MemberItem {
  kind: LoadAtomKind;
  title: string;
  projectId: string;
  projectName: string;
  due: string | null;
  priority: MarketingProjectPriority;
  /** Whole days from today (null = undated). */
  days: number | null;
  overdue: boolean;
}

export interface MemberLoad {
  name: string;
  role: string | null;
  capacity: number;
  active: boolean;
  loadPoints: number;
  openTasks: number;
  projectsOwned: number;
  projectsInvolved: number;
  overdue: number;
  dueSoon: number;
  utilisation: number;
  tone: WorkloadTone;
  /** Open tasks + owned projects, soonest-first (for the drill-down). */
  items: MemberItem[];
}

export interface WorkloadTeam {
  people: number;
  avgUtilisation: number;
  overCapacity: number;
  underCapacity: number;
  openTasks: number;
}

export interface WorkloadFilters {
  unit: string;
}

export interface WorkloadView {
  today: string;
  filters: WorkloadFilters;
  members: MemberLoad[];
  team: WorkloadTeam;
  unassigned: { count: number; items: MemberItem[] };
  units: string[];
}

export function utilisationTone(pct: number): WorkloadTone {
  if (pct > 100) return "over";
  if (pct >= 85) return "warn";
  return "ok";
}

function sortItems(a: MemberItem, b: MemberItem): number {
  const ad = a.days === null ? Number.POSITIVE_INFINITY : a.days;
  const bd = b.days === null ? Number.POSITIVE_INFINITY : b.days;
  return ad - bd || a.projectName.localeCompare(b.projectName);
}

interface Acc {
  items: MemberItem[];
  loadPoints: number;
  openTasks: number;
  projectsOwned: number;
  projectIds: Set<string>;
  overdue: number;
  dueSoon: number;
}

/** Build the whole Team Workload view from load atoms + the roster + today. */
export function buildWorkload(
  atoms: LoadAtom[],
  members: TeamMemberInput[],
  today: string,
  filters: Partial<WorkloadFilters> = {},
): WorkloadView {
  const unit = filters.unit ?? "ALL";
  const memberByName = new Map(members.map((m) => [m.name, m]));
  const units = Array.from(
    new Set(atoms.map((a) => a.unit).filter((u): u is string => !!u)),
  ).sort((a, b) => a.localeCompare(b));

  const scoped = unit === "ALL" ? atoms : atoms.filter((a) => a.unit === unit);

  const acc = new Map<string, Acc>();
  const ensure = (name: string): Acc => {
    let g = acc.get(name);
    if (!g) {
      g = {
        items: [],
        loadPoints: 0,
        openTasks: 0,
        projectsOwned: 0,
        projectIds: new Set(),
        overdue: 0,
        dueSoon: 0,
      };
      acc.set(name, g);
    }
    return g;
  };

  const toItem = (a: LoadAtom): MemberItem => {
    const days = a.due ? daysBetween(today, a.due) : null;
    return {
      kind: a.kind,
      title: a.title,
      projectId: a.projectId,
      projectName: a.projectName,
      due: a.due,
      priority: a.priority,
      days,
      overdue: days !== null && days < 0,
    };
  };

  const unassignedItems: MemberItem[] = [];
  let unassignedCount = 0;

  for (const a of scoped) {
    const item = toItem(a);
    if (!a.person) {
      if (a.kind === "task") {
        unassignedCount++;
        unassignedItems.push(item);
      }
      continue;
    }
    const g = ensure(a.person);
    g.items.push(item);
    g.projectIds.add(a.projectId);
    g.loadPoints += a.weight;
    if (a.kind === "task") g.openTasks++;
    if (a.kind === "project") g.projectsOwned++;
    if (item.overdue) g.overdue++;
    else if (item.days !== null && item.days <= 7) g.dueSoon++;
  }

  // Active roster members with no current load still appear (they have capacity).
  for (const m of members) if (m.active) ensure(m.name);

  const members2: MemberLoad[] = Array.from(acc.entries())
    .map(([name, g]) => {
      const m = memberByName.get(name);
      const capacity = m?.capacity ?? DEFAULT_CAPACITY;
      const active = m?.active ?? true;
      const utilisation =
        capacity > 0 ? Math.round((g.loadPoints / capacity) * 100) : 0;
      return {
        name,
        role: m?.role ?? null,
        capacity,
        active,
        loadPoints: g.loadPoints,
        openTasks: g.openTasks,
        projectsOwned: g.projectsOwned,
        projectsInvolved: g.projectIds.size,
        overdue: g.overdue,
        dueSoon: g.dueSoon,
        utilisation,
        tone: utilisationTone(utilisation),
        items: g.items.sort(sortItems),
      };
    })
    // Hide inactive people who have nothing on their plate.
    .filter((m) => m.active || m.loadPoints > 0 || m.openTasks > 0)
    .sort(
      (a, b) =>
        b.utilisation - a.utilisation ||
        b.loadPoints - a.loadPoints ||
        a.name.localeCompare(b.name),
    );

  const people = members2.length;
  const team: WorkloadTeam = {
    people,
    avgUtilisation: people
      ? Math.round(members2.reduce((s, m) => s + m.utilisation, 0) / people)
      : 0,
    overCapacity: members2.filter((m) => m.utilisation > 100).length,
    underCapacity: members2.filter((m) => m.tone === "ok").length,
    openTasks: scoped.filter((a) => a.kind === "task").length,
  };

  return {
    today,
    filters: { unit },
    members: members2,
    team,
    unassigned: {
      count: unassignedCount,
      items: unassignedItems.sort(sortItems),
    },
    units,
  };
}
