/**
 * Project Timelines — DB read layer. Server-only (Prisma).
 *
 * One row per ACTIVE project (not archived, not deleted) that has at least one
 * checklist step, with its steps in order. The timeline is just the project's
 * task checklist, so nothing new is stored. `due` is a @db.Date, emitted as
 * "YYYY-MM-DD"; `createdAt` is a timestamp, emitted as its date part.
 */

import { prisma } from "@/lib/prisma";
import { taskAssignees } from "@/lib/marketing-os/projects";
import type { ProjectTimelineRaw } from "@/lib/marketing-os/timelines";

function ymd(d: Date | null): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

/**
 * A timestamp's calendar date in the server's local zone — the same basis as
 * calendar.ts `todayYmd()` and the `<input type="date">` range picker. `due` is
 * a @db.Date (a pure calendar date) so it uses `ymd()`, but `createdAt` is a
 * real instant: converting it with `toISOString()` would shift it to the UTC
 * day and, in UTC+8 (Bali), drop the whole 00:00–08:00 window to the day before,
 * breaking the "trace by creation date" filter.
 */
function localYmd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate(),
  ).padStart(2, "0")}`;
}

/** Active projects that have a checklist, each with its ordered steps. */
export async function listProjectTimelines(): Promise<ProjectTimelineRaw[]> {
  const projects = await prisma.marketingProject.findMany({
    where: { deletedAt: null, archivedAt: null },
    orderBy: [{ due: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    include: {
      tasks: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          title: true,
          due: true,
          done: true,
          assignees: true,
          assignee: true,
        },
      },
    },
  });

  return projects
    .filter((p) => p.tasks.length > 0)
    .map((p) => ({
      projectId: p.id,
      name: p.name,
      owner: p.owner,
      unit: p.unit,
      priority: p.priority,
      status: p.status,
      createdAt: localYmd(p.createdAt),
      due: ymd(p.due),
      steps: p.tasks.map((t) => ({
        id: t.id,
        title: t.title,
        due: ymd(t.due),
        done: t.done,
        assignees: taskAssignees(t),
      })),
    }));
}
