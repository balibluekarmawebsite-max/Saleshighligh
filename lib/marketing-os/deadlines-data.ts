/**
 * Deadlines & Follow-ups — DB read layer. Server-only (Prisma).
 *
 * Flattens every project and every task into a single `RawDeadline[]` the pure
 * `buildDeadlineView` can bucket. A project contributes one project-level line
 * (its own due date / status); each task contributes a task-level line (its own
 * due date + assignee). `due` is a @db.Date, emitted as "YYYY-MM-DD".
 */

import { prisma } from "@/lib/prisma";
import { taskAssignees } from "@/lib/marketing-os/projects";
import { listMarketingTeam } from "@/lib/marketing-os/projects-data";
import type { RawDeadline } from "@/lib/marketing-os/deadlines";

function ymd(d: Date | null): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

/** Every project + task flattened into raw deadline rows (open and closed). */
export async function listRawDeadlines(): Promise<RawDeadline[]> {
  const [projects, team] = await Promise.all([
    prisma.marketingProject.findMany({
      orderBy: [{ due: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      include: {
        tasks: {
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          select: {
            id: true,
            title: true,
            done: true,
            assignees: true,
            assignee: true,
            due: true,
          },
        },
      },
    }),
    listMarketingTeam(),
  ]);

  // Resolve a project's assignee USER ids to display names for the "Assigned
  // to" filter (unknown ids are dropped).
  const nameById = new Map(team.map((m) => [m.id, m.name]));
  const assigneeNames = (ids: string[]): string[] =>
    ids.map((id) => nameById.get(id)).filter((n): n is string => Boolean(n));

  const rows: RawDeadline[] = [];
  for (const p of projects) {
    const projectAssignees = assigneeNames(p.assigneeIds);
    rows.push({
      key: p.id,
      kind: "project",
      taskId: null,
      title: p.name,
      projectId: p.id,
      projectName: p.name,
      unit: p.unit,
      units: p.units,
      owner: p.owner,
      assignees: projectAssignees,
      priority: p.priority,
      status: p.status,
      due: ymd(p.due),
      done: p.status === "DONE",
      since: ymd(p.updatedAt),
    });
    for (const t of p.tasks) {
      rows.push({
        key: `task:${t.id}`,
        kind: "task",
        taskId: t.id,
        title: t.title,
        projectId: p.id,
        projectName: p.name,
        unit: p.unit,
        units: p.units,
        // The person on the hook for a task is its first assignee, else the project owner.
        owner: taskAssignees(t)[0] ?? p.owner,
        // A task inherits its project's assigned team for the "Assigned to" filter.
        assignees: projectAssignees,
        priority: p.priority,
        status: p.status,
        due: ymd(t.due),
        done: t.done,
        since: null,
      });
    }
  }
  return rows;
}
