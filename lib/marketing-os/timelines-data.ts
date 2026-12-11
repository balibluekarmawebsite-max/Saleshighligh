/**
 * Project Timelines — DB read layer. Server-only (Prisma).
 *
 * One row per ACTIVE project (not archived, not deleted) that has at least one
 * checklist step, with its steps in order. The timeline is just the project's
 * task checklist, so nothing new is stored. `due` is a @db.Date, emitted as
 * "YYYY-MM-DD"; `createdAt` is a timestamp, emitted as its date part.
 */

import { prisma } from "@/lib/prisma";
import type { ProjectTimelineRaw } from "@/lib/marketing-os/timelines";

function ymd(d: Date | null): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

/** Active projects that have a checklist, each with its ordered steps. */
export async function listProjectTimelines(): Promise<ProjectTimelineRaw[]> {
  const projects = await prisma.marketingProject.findMany({
    where: { deletedAt: null, archivedAt: null },
    orderBy: [{ due: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    include: {
      tasks: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: { id: true, title: true, due: true, done: true },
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
      createdAt: ymd(p.createdAt) ?? "",
      due: ymd(p.due),
      steps: p.tasks.map((t) => ({
        id: t.id,
        title: t.title,
        due: ymd(t.due),
        done: t.done,
      })),
    }));
}
