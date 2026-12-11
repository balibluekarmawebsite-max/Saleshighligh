"use server";

import { revalidatePath } from "next/cache";

import { logAudit } from "@/lib/audit";
import { canAccessMosSection, getCurrentUser } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { todayYmd } from "@/lib/marketing-os/calendar";
import type { RawDeadline } from "@/lib/marketing-os/deadlines";
import { listRawDeadlines } from "@/lib/marketing-os/deadlines-data";
import { computeAutoProgress } from "@/lib/marketing-os/projects";
import type { ProjectTimelineRaw } from "@/lib/marketing-os/timelines";
import { listProjectTimelines } from "@/lib/marketing-os/timelines-data";

async function requireAccess(): Promise<boolean> {
  return canAccessMosSection(await getCurrentUser(), "deadlines");
}

export interface DeadlinesResult {
  ok: boolean;
  error?: string;
  raw?: RawDeadline[];
  timelines?: ProjectTimelineRaw[];
  today?: string;
}

/** Load every project + task flattened into raw deadline rows, plus today. */
export async function listDeadlinesAction(): Promise<DeadlinesResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Deadlines." };
  const [raw, timelines] = await Promise.all([
    listRawDeadlines(),
    listProjectTimelines(),
  ]);
  return { ok: true, raw, timelines, today: todayYmd() };
}

/** When a project is in auto-progress mode, recompute its progress from tasks. */
async function syncAutoProgress(projectId: string): Promise<void> {
  const project = await prisma.marketingProject.findUnique({
    where: { id: projectId },
    select: { autoProgress: true, tasks: { select: { done: true } } },
  });
  if (!project?.autoProgress) return;
  await prisma.marketingProject.update({
    where: { id: projectId },
    data: { progress: computeAutoProgress(project.tasks) },
  });
}

/** Tick a task done / undone straight from the deadline list; returns fresh data. */
export async function toggleDeadlineTaskAction(input: {
  id: string;
  done: boolean;
}): Promise<DeadlinesResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Deadlines." };
  if (!input.id) return { ok: false, error: "Missing task id." };
  const task = await prisma.projectTask.findUnique({
    where: { id: input.id },
    select: { projectId: true },
  });
  if (!task) return { ok: false, error: "That task no longer exists." };
  await prisma.projectTask.update({
    where: { id: input.id },
    data: { done: input.done },
  });
  await syncAutoProgress(task.projectId);
  // Keep an open Projects board consistent, then hand back the fresh dataset so
  // the deadline board re-renders with no extra round-trip.
  revalidatePath("/marketing-os/projects");
  revalidatePath("/marketing-os/deadlines");
  const [raw, timelines] = await Promise.all([
    listRawDeadlines(),
    listProjectTimelines(),
  ]);
  return { ok: true, raw, timelines, today: todayYmd() };
}

/** Email the project's owner (person in charge) a nudge about its status. */
export async function nudgeDeadlineOwnerAction(
  projectId: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Deadlines." };
  if (!projectId) return { ok: false, message: "Missing project id." };
  const { sendProjectNotification } =
    await import("@/lib/marketing-os/project-notify");
  const r = await sendProjectNotification(projectId);
  if (r.ok) await logAudit("mos_project_notify", projectId, {}).catch(() => {});
  return { ok: r.ok, message: r.message };
}
