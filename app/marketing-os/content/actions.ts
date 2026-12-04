"use server";

import { revalidatePath } from "next/cache";

import { logAudit } from "@/lib/audit";
import { canAccessMosSection, getCurrentUser } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import {
  isValidStage,
  resolvePlatform,
  type ContentDraft,
  type ContentItemRow,
} from "@/lib/marketing-os/content";
import {
  listContentItems,
  publishToDate,
} from "@/lib/marketing-os/content-data";
import { extractContentItems } from "@/lib/marketing-os/content-ai";
import type { GroqImage } from "@/lib/weekly/groq";

async function requireAccess(): Promise<boolean> {
  return canAccessMosSection(await getCurrentUser(), "content");
}

export interface ContentResult {
  ok: boolean;
  error?: string;
  items?: ContentItemRow[];
}

export async function listContentAction(): Promise<ContentResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Content Pipeline." };
  return { ok: true, items: await listContentItems() };
}

function dataFrom(d: ContentDraft) {
  return {
    title: d.title.trim(),
    platform: resolvePlatform(d.platform || "Other"),
    unit: d.unit?.trim() || null,
    owner: d.owner?.trim() || null,
    stage: isValidStage(d.stage) ? d.stage : "IDEA",
    format: d.format?.trim() || null,
    publishDate: publishToDate(d.publishDate),
    caption: d.caption?.trim() || null,
    link: d.link?.trim() || null,
  };
}

export interface SaveResult {
  ok: boolean;
  error?: string;
  items?: ContentItemRow[];
}

export async function createContentAction(
  draft: ContentDraft,
): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Content Pipeline." };
  if (!draft.title?.trim()) return { ok: false, error: "A title is required." };
  const count = await prisma.contentItem.count({
    where: { stage: draft.stage },
  });
  await prisma.contentItem.create({
    data: { ...dataFrom(draft), sortOrder: count },
  });
  revalidatePath("/marketing-os/content");
  return { ok: true, items: await listContentItems() };
}

export async function updateContentAction(input: {
  id: string;
  draft: ContentDraft;
}): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Content Pipeline." };
  if (!input.id) return { ok: false, error: "Missing id." };
  await prisma.contentItem.update({
    where: { id: input.id },
    data: dataFrom(input.draft),
  });
  revalidatePath("/marketing-os/content");
  return { ok: true, items: await listContentItems() };
}

export async function deleteContentAction(id: string): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Content Pipeline." };
  await prisma.contentItem.deleteMany({ where: { id } });
  revalidatePath("/marketing-os/content");
  return { ok: true, items: await listContentItems() };
}

/** Move a card to another stage (drag-and-drop). */
export async function moveContentAction(input: {
  id: string;
  stage: string;
}): Promise<{ ok: boolean; error?: string }> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Content Pipeline." };
  if (!input.id || !isValidStage(input.stage))
    return { ok: false, error: "Invalid move." };
  await prisma.contentItem.update({
    where: { id: input.id },
    data: { stage: input.stage },
  });
  revalidatePath("/marketing-os/content");
  return { ok: true };
}

export interface BulkResult {
  ok: boolean;
  error?: string;
  added?: number;
  items?: ContentItemRow[];
}

export async function bulkCreateContentAction(
  drafts: ContentDraft[],
): Promise<BulkResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Content Pipeline." };
  const clean = drafts.filter((d) => d.title?.trim());
  if (clean.length === 0) return { ok: false, error: "Nothing to add." };
  await prisma.contentItem.createMany({ data: clean.map(dataFrom) });
  revalidatePath("/marketing-os/content");
  return { ok: true, added: clean.length, items: await listContentItems() };
}

export interface ExtractResult {
  ok: boolean;
  error?: string;
  items?: ContentDraft[];
}

export async function extractContentAction(input: {
  text?: string | null;
  image?: GroqImage | null;
  refYear: number;
}): Promise<ExtractResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Content Pipeline." };
  const r = await extractContentItems(input);
  return r.ok ? { ok: true, items: r.items } : { ok: false, error: r.error };
}

/** Put a dated content item onto the Marketing Calendar as a CONTENT event. */
export async function addContentToCalendarAction(
  id: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Content Pipeline." };
  const item = await prisma.contentItem.findUnique({ where: { id } });
  if (!item) return { ok: false, message: "That item no longer exists." };
  if (!item.publishDate)
    return { ok: false, message: "Set a publish date first." };

  const title = `${item.title} (${item.platform})`;
  const existing = await prisma.marketingEvent.findFirst({
    where: { date: item.publishDate, title, type: "CONTENT" },
  });
  if (existing) return { ok: true, message: "Already on the calendar." };

  await prisma.marketingEvent.create({
    data: {
      date: item.publishDate,
      type: "CONTENT",
      title,
      unit: item.unit,
      notes: item.caption,
    },
  });
  await logAudit("mos_content_to_calendar", id, {}).catch(() => {});
  revalidatePath("/marketing-os/calendar");
  return { ok: true, message: "Added to the Marketing Calendar." };
}
