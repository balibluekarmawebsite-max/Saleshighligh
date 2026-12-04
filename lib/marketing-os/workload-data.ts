/**
 * Team Workload — DB read layer. Server-only (Prisma).
 *
 * Flattens every non-finished project and its open tasks into `LoadAtom`s the
 * pure `buildWorkload` can aggregate: one project atom (ownership context, no
 * load) per project, and one task atom (priority-weighted load) per open task.
 * The roster + capacity overrides come from the team_members table.
 */

import { prisma } from "@/lib/prisma";
import {
  PRIORITY_WEIGHT,
  type LoadAtom,
  type TeamMemberInput,
} from "@/lib/marketing-os/workload";

function ymd(d: Date | null): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

function clean(name: string | null): string | null {
  const t = name?.trim();
  return t ? t : null;
}

/** Every open task (weighted) + every project (ownership context) as atoms. */
export async function listWorkloadAtoms(): Promise<LoadAtom[]> {
  const projects = await prisma.marketingProject.findMany({
    where: { status: { not: "DONE" } },
    include: {
      tasks: {
        where: { done: false },
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
        select: { title: true, assignee: true, due: true },
      },
    },
  });

  const atoms: LoadAtom[] = [];
  for (const p of projects) {
    atoms.push({
      person: clean(p.owner),
      kind: "project",
      weight: 0,
      projectId: p.id,
      projectName: p.name,
      title: p.name,
      unit: p.unit,
      due: ymd(p.due),
      priority: p.priority,
    });
    for (const t of p.tasks) {
      atoms.push({
        person: clean(t.assignee),
        kind: "task",
        weight: PRIORITY_WEIGHT[p.priority],
        projectId: p.id,
        projectName: p.name,
        title: t.title,
        unit: p.unit,
        due: ymd(t.due),
        priority: p.priority,
      });
    }
  }
  return atoms;
}

/** The saved roster (role + capacity overrides + active flag), by name. */
export async function listTeamMembers(): Promise<TeamMemberInput[]> {
  const rows = await prisma.teamMember.findMany({ orderBy: { name: "asc" } });
  return rows.map((m) => ({
    name: m.name,
    role: m.role,
    capacity: m.capacity,
    active: m.active,
  }));
}
