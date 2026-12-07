/**
 * Project Database — DB read layer + date converters. Server-only (Prisma).
 * `due` is a @db.Date; converted to/from "YYYY-MM-DD" at the boundary.
 */

import { prisma } from "@/lib/prisma";
import type {
  MarketingProjectRow,
  MarketingTeamMember,
  ProjectAttachmentRow,
  ProjectThread,
  ProjectTaskRow,
} from "@/lib/marketing-os/projects";

export function dueToDate(ymd: string | null): Date | null {
  return ymd ? new Date(`${ymd}T00:00:00.000Z`) : null;
}

function ymd(d: Date | null): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

function toRow(p: {
  id: string;
  name: string;
  unit: string | null;
  owner: string | null;
  priority: MarketingProjectRow["priority"];
  stage: string;
  status: MarketingProjectRow["status"];
  progress: number;
  autoProgress: boolean;
  assigneeIds: string[];
  due: Date | null;
  notes: string | null;
  tasks: { done: boolean }[];
}): MarketingProjectRow {
  return {
    id: p.id,
    name: p.name,
    unit: p.unit,
    owner: p.owner,
    priority: p.priority,
    stage: p.stage,
    status: p.status,
    progress: p.progress,
    autoProgress: p.autoProgress,
    assigneeIds: p.assigneeIds,
    due: ymd(p.due),
    notes: p.notes,
    taskCount: p.tasks.length,
    doneCount: p.tasks.filter((t) => t.done).length,
  };
}

/** The assignable team: users who can access Marketing OS (ADMIN or granted). */
export async function listMarketingTeam(): Promise<MarketingTeamMember[]> {
  const users = await prisma.user.findMany({
    where: {
      OR: [{ role: "ADMIN" }, { canAccessMarketingOs: true }],
      email: { not: null },
    },
    select: { id: true, name: true, email: true },
    orderBy: [{ name: "asc" }, { email: "asc" }],
  });
  return users
    .filter((u): u is { id: string; name: string | null; email: string } =>
      Boolean(u.email),
    )
    .map((u) => ({ id: u.id, name: u.name?.trim() || u.email, email: u.email }));
}

/** All projects, due soonest first (undated last), with task roll-up counts. */
export async function listProjects(): Promise<MarketingProjectRow[]> {
  const rows = await prisma.marketingProject.findMany({
    orderBy: [{ due: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    include: { tasks: { select: { done: true } } },
  });
  return rows.map(toRow);
}

/** The task checklist for one project, in order. */
export async function listProjectTasks(
  projectId: string,
): Promise<ProjectTaskRow[]> {
  const rows = await prisma.projectTask.findMany({
    where: { projectId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  return rows.map((t) => ({
    id: t.id,
    title: t.title,
    done: t.done,
    assignee: t.assignee,
    due: ymd(t.due),
  }));
}

function toAttachment(a: {
  id: string;
  kind: "FILE" | "LINK";
  url: string;
  name: string;
  mime: string | null;
}): ProjectAttachmentRow {
  return { id: a.id, kind: a.kind, url: a.url, name: a.name, mime: a.mime };
}

/** The conversation + attachments for one project. */
export async function getProjectThread(
  projectId: string,
): Promise<ProjectThread> {
  const [comments, projectAttachments] = await Promise.all([
    prisma.projectComment.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" },
      include: { attachments: { orderBy: { createdAt: "asc" } } },
    }),
    prisma.projectAttachment.findMany({
      where: { projectId, commentId: null },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  return {
    comments: comments.map((c) => ({
      id: c.id,
      author: c.author,
      body: c.body,
      createdAt: c.createdAt.toISOString(),
      attachments: c.attachments.map(toAttachment),
    })),
    attachments: projectAttachments.map(toAttachment),
  };
}
