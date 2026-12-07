"use server";

import { revalidatePath } from "next/cache";

import { logAudit } from "@/lib/audit";
import { canAccessMarketingOs, getCurrentUser } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import {
  computeAutoProgress,
  normalizeProjectDraft,
  normalizeTaskDraft,
  resolvePriority,
  resolveStage,
  resolveStatus,
  type GroupField,
  type MarketingProjectPriority,
  type MarketingProjectRow,
  type MarketingProjectStatus,
  type MarketingTeamMember,
  type ProjectDraft,
  type ProjectTaskRow,
  type TaskDraft,
} from "@/lib/marketing-os/projects";
import { extractMarketingProjects } from "@/lib/marketing-os/projects-ai";
import {
  dueToDate,
  listMarketingTeam,
  listProjectTasks,
  listProjects,
} from "@/lib/marketing-os/projects-data";

async function requireAccess(): Promise<boolean> {
  return canAccessMarketingOs(await getCurrentUser());
}

export interface ProjectsResult {
  ok: boolean;
  error?: string;
  projects?: MarketingProjectRow[];
}

export async function listMarketingProjectsAction(): Promise<ProjectsResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Marketing OS." };
  return { ok: true, projects: await listProjects() };
}

export interface SaveResult {
  ok: boolean;
  message?: string;
}

function dataFrom(draft: ProjectDraft) {
  return {
    name: draft.name,
    unit: draft.unit,
    owner: draft.owner,
    priority: draft.priority,
    stage: draft.stage,
    status: draft.status,
    progress: draft.progress,
    autoProgress: draft.autoProgress,
    assigneeIds: draft.assigneeIds,
    due: dueToDate(draft.due),
    notes: draft.notes,
  };
}

/** List the assignable Marketing OS team (users with access). */
export interface TeamResult {
  ok: boolean;
  team?: MarketingTeamMember[];
}
export async function listMarketingTeamAction(): Promise<TeamResult> {
  if (!(await requireAccess())) return { ok: false };
  return { ok: true, team: await listMarketingTeam() };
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

export async function createMarketingProjectAction(
  input: ProjectDraft,
): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Marketing OS." };
  const draft = normalizeProjectDraft(input);
  if (!draft) return { ok: false, message: "A project needs a name." };
  const created = await prisma.marketingProject.create({
    data: dataFrom(draft),
  });
  await logAudit("mos_project_create", draft.name, {
    status: draft.status,
    assignees: draft.assigneeIds.length,
  }).catch(() => {});
  // Email the assigned team that they're on a new project.
  let message: string | undefined;
  if (draft.assigneeIds.length > 0) {
    const { sendNewProjectEmail } =
      await import("@/lib/marketing-os/project-notify");
    const r = await sendNewProjectEmail(created.id, draft.assigneeIds);
    message = r.message;
  }
  revalidatePath("/marketing-os/projects");
  return { ok: true, message };
}

export async function updateMarketingProjectAction(
  input: { id: string } & ProjectDraft,
): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Marketing OS." };
  const draft = normalizeProjectDraft(input);
  if (!draft) return { ok: false, message: "A project needs a name." };
  if (!input.id) return { ok: false, message: "Missing project id." };
  // Who was already assigned, so we only email the newly-added people.
  const before = await prisma.marketingProject.findUnique({
    where: { id: input.id },
    select: { assigneeIds: true },
  });
  try {
    await prisma.marketingProject.update({
      where: { id: input.id },
      data: dataFrom(draft),
    });
  } catch {
    return { ok: false, message: "That project no longer exists." };
  }
  await syncAutoProgress(input.id);
  await logAudit("mos_project_update", draft.name, { id: input.id }).catch(
    () => {},
  );
  let message: string | undefined;
  const prev = new Set(before?.assigneeIds ?? []);
  const added = draft.assigneeIds.filter((id) => !prev.has(id));
  if (added.length > 0) {
    const { sendNewProjectEmail } =
      await import("@/lib/marketing-os/project-notify");
    const r = await sendNewProjectEmail(input.id, added);
    message = r.message;
  }
  revalidatePath("/marketing-os/projects");
  return { ok: true, message };
}

export async function deleteMarketingProjectAction(
  id: string,
): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Marketing OS." };
  if (!id) return { ok: false, message: "Missing project id." };
  await prisma.marketingProject.deleteMany({ where: { id } });
  await logAudit("mos_project_delete", id, {}).catch(() => {});
  revalidatePath("/marketing-os/projects");
  return { ok: true };
}

/** Set a single group field (drag-and-drop between board columns). */
export async function moveProjectAction(input: {
  id: string;
  field: GroupField;
  value: string;
}): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Marketing OS." };
  if (!input.id) return { ok: false, message: "Missing project id." };
  const data: {
    status?: MarketingProjectStatus;
    priority?: MarketingProjectPriority;
    stage?: string;
    owner?: string | null;
    unit?: string | null;
  } = {};
  switch (input.field) {
    case "status":
      data.status = resolveStatus(input.value);
      break;
    case "priority":
      data.priority = resolvePriority(input.value);
      break;
    case "stage":
      data.stage = resolveStage(input.value);
      break;
    case "owner":
      data.owner = input.value.trim() || null;
      break;
    case "unit":
      data.unit = input.value.trim() || null;
      break;
    default:
      return { ok: false, message: "Invalid field." };
  }
  try {
    await prisma.marketingProject.update({ where: { id: input.id }, data });
  } catch {
    return { ok: false, message: "That project no longer exists." };
  }
  revalidatePath("/marketing-os/projects");
  return { ok: true };
}

export interface ExtractResult {
  ok: boolean;
  error?: string;
  projects?: ProjectDraft[];
}

export async function extractMarketingProjectsAction(input: {
  text?: string | null;
  imageBase64?: string | null;
  imageMediaType?: string | null;
  refYear: number;
}): Promise<ExtractResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Marketing OS." };
  const image =
    input.imageBase64 && input.imageMediaType
      ? { data: input.imageBase64, mediaType: input.imageMediaType }
      : null;
  const r = await extractMarketingProjects({
    text: input.text,
    image,
    refYear: input.refYear,
  });
  return r.ok
    ? { ok: true, projects: r.projects }
    : { ok: false, error: r.error };
}

export interface BulkResult {
  ok: boolean;
  message?: string;
  count?: number;
}

export async function bulkCreateMarketingProjectsAction(
  drafts: ProjectDraft[],
): Promise<BulkResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Marketing OS." };
  const clean = (drafts ?? [])
    .map(normalizeProjectDraft)
    .filter((d): d is ProjectDraft => d !== null);
  if (clean.length === 0)
    return { ok: false, message: "No valid projects to add." };
  await prisma.marketingProject.createMany({ data: clean.map(dataFrom) });
  await logAudit("mos_project_bulk", String(clean.length), {}).catch(() => {});
  revalidatePath("/marketing-os/projects");
  return { ok: true, count: clean.length };
}

// ── Task checklist ───────────────────────────────────────────────────────────

export interface TasksResult {
  ok: boolean;
  error?: string;
  tasks?: ProjectTaskRow[];
}

export async function listProjectTasksAction(
  projectId: string,
): Promise<TasksResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Marketing OS." };
  if (!projectId) return { ok: false, error: "Missing project id." };
  return { ok: true, tasks: await listProjectTasks(projectId) };
}

export async function createProjectTaskAction(
  input: { projectId: string } & TaskDraft,
): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Marketing OS." };
  const draft = normalizeTaskDraft(input);
  if (!draft) return { ok: false, message: "A task needs a title." };
  if (!input.projectId) return { ok: false, message: "Missing project id." };
  const count = await prisma.projectTask.count({
    where: { projectId: input.projectId },
  });
  await prisma.projectTask.create({
    data: {
      projectId: input.projectId,
      title: draft.title,
      assignee: draft.assignee,
      due: dueToDate(draft.due),
      sortOrder: count,
    },
  });
  await syncAutoProgress(input.projectId);
  revalidatePath("/marketing-os/projects");
  return { ok: true };
}

export async function toggleProjectTaskAction(input: {
  id: string;
  done: boolean;
}): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Marketing OS." };
  if (!input.id) return { ok: false, message: "Missing task id." };
  const task = await prisma.projectTask.findUnique({
    where: { id: input.id },
    select: { projectId: true },
  });
  if (!task) return { ok: false, message: "That task no longer exists." };
  await prisma.projectTask.update({
    where: { id: input.id },
    data: { done: input.done },
  });
  await syncAutoProgress(task.projectId);
  revalidatePath("/marketing-os/projects");
  return { ok: true };
}

export async function deleteProjectTaskAction(id: string): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Marketing OS." };
  if (!id) return { ok: false, message: "Missing task id." };
  const task = await prisma.projectTask.findUnique({
    where: { id },
    select: { projectId: true },
  });
  await prisma.projectTask.deleteMany({ where: { id } });
  if (task) await syncAutoProgress(task.projectId);
  revalidatePath("/marketing-os/projects");
  return { ok: true };
}

// ── Email notification ───────────────────────────────────────────────────────

/** Email the project's owner (person in charge) its current status. */
export async function notifyProjectOwnerAction(
  projectId: string,
): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Marketing OS." };
  if (!projectId) return { ok: false, message: "Missing project id." };
  const { sendProjectNotification } =
    await import("@/lib/marketing-os/project-notify");
  const r = await sendProjectNotification(projectId);
  if (r.ok) await logAudit("mos_project_notify", projectId, {}).catch(() => {});
  return { ok: r.ok, message: r.message };
}
