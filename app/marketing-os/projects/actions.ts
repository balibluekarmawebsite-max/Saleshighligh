"use server";

import { revalidatePath } from "next/cache";

import { logAudit } from "@/lib/audit";
import { canAccessMarketingOs, getCurrentUser } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import {
  normalizeProjectDraft,
  resolvePriority,
  resolveStage,
  resolveStatus,
  type GroupField,
  type MarketingProjectPriority,
  type MarketingProjectRow,
  type MarketingProjectStatus,
  type ProjectDraft,
} from "@/lib/marketing-os/projects";
import { extractMarketingProjects } from "@/lib/marketing-os/projects-ai";
import { dueToDate, listProjects } from "@/lib/marketing-os/projects-data";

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
    due: dueToDate(draft.due),
    notes: draft.notes,
  };
}

export async function createMarketingProjectAction(
  input: ProjectDraft,
): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Marketing OS." };
  const draft = normalizeProjectDraft(input);
  if (!draft) return { ok: false, message: "A project needs a name." };
  await prisma.marketingProject.create({ data: dataFrom(draft) });
  await logAudit("mos_project_create", draft.name, {
    status: draft.status,
  }).catch(() => {});
  revalidatePath("/marketing-os/projects");
  return { ok: true };
}

export async function updateMarketingProjectAction(
  input: { id: string } & ProjectDraft,
): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Marketing OS." };
  const draft = normalizeProjectDraft(input);
  if (!draft) return { ok: false, message: "A project needs a name." };
  if (!input.id) return { ok: false, message: "Missing project id." };
  try {
    await prisma.marketingProject.update({
      where: { id: input.id },
      data: dataFrom(draft),
    });
  } catch {
    return { ok: false, message: "That project no longer exists." };
  }
  await logAudit("mos_project_update", draft.name, { id: input.id }).catch(
    () => {},
  );
  revalidatePath("/marketing-os/projects");
  return { ok: true };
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
