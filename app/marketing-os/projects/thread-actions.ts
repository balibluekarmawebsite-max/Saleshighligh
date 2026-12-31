"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";

import { logAudit } from "@/lib/audit";
import { canAccessMarketingOs, getCurrentUser } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { deleteObject, uploadObject } from "@/lib/storage";
import type { ProjectThread } from "@/lib/marketing-os/projects";

async function me() {
  const user = await getCurrentUser();
  return canAccessMarketingOs(user) ? user : null;
}
function displayName(user: { name?: string | null } | null): string {
  return user?.name?.trim() || "Team member";
}

export interface ThreadResult {
  ok: boolean;
  error?: string;
  thread?: ProjectThread;
}

export async function getProjectThreadAction(
  projectId: string,
): Promise<ThreadResult> {
  if (!(await me())) return { ok: false, error: "No access to Marketing OS." };
  if (!projectId) return { ok: false, error: "Missing project id." };
  const { getProjectThread } = await import("@/lib/marketing-os/projects-data");
  return { ok: true, thread: await getProjectThread(projectId) };
}

export interface ThreadSaveResult {
  ok: boolean;
  message?: string;
  id?: string;
}

export async function addProjectCommentAction(input: {
  projectId: string;
  body: string;
  /** True when the client will attach files/links to this message next; lets a
   *  message be posted with attachments but no text. */
  hasAttachments?: boolean;
}): Promise<ThreadSaveResult> {
  const user = await me();
  if (!user) return { ok: false, message: "No access to Marketing OS." };
  const body = String(input.body ?? "").trim();
  if (!input.projectId) return { ok: false, message: "Missing project id." };
  if (!body && !input.hasAttachments)
    return { ok: false, message: "Write a message or attach a file first." };
  const c = await prisma.projectComment.create({
    data: { projectId: input.projectId, author: displayName(user), body },
    select: { id: true },
  });
  await logAudit("mos_project_comment", input.projectId, {}).catch(() => {});
  revalidatePath("/marketing-os/projects");
  return { ok: true, id: c.id };
}

/**
 * Email the project owner + assigned team that a new message was posted (author
 * excluded). Called by the composer once the message and any attachments are
 * saved, so the email includes attachment links. Best-effort: a mail failure
 * never undoes the post.
 */
export async function notifyProjectCommentAction(
  commentId: string,
): Promise<{ ok: boolean; sent: number; message?: string }> {
  const user = await me();
  if (!user) return { ok: false, sent: 0, message: "No access to Marketing OS." };
  if (!commentId) return { ok: false, sent: 0, message: "Missing message id." };
  const { sendNewCommentEmail } = await import(
    "@/lib/marketing-os/project-notify"
  );
  const r = await sendNewCommentEmail(commentId, { excludeEmail: user.email });
  if (r.sent > 0)
    await logAudit("mos_project_comment_notify", r.projectId ?? commentId, {
      sent: r.sent,
    }).catch(() => {});
  return { ok: r.ok, sent: r.sent, message: r.message };
}

export async function deleteProjectCommentAction(
  id: string,
): Promise<ThreadSaveResult> {
  if (!(await me()))
    return { ok: false, message: "No access to Marketing OS." };
  if (!id) return { ok: false, message: "Missing comment id." };
  // Remove the stored files of this comment's attachments, then the row (cascade
  // deletes the attachment rows).
  const keys = await prisma.projectAttachment.findMany({
    where: { commentId: id, kind: "FILE", storageKey: { not: null } },
    select: { storageKey: true },
  });
  await prisma.projectComment.deleteMany({ where: { id } });
  for (const k of keys)
    if (k.storageKey) await deleteObject(k.storageKey).catch(() => {});
  revalidatePath("/marketing-os/projects");
  return { ok: true };
}

const MIME_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "application/pdf": "pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.ms-excel": "xls",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    "docx",
  "application/msword": "doc",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation":
    "pptx",
  "application/vnd.ms-powerpoint": "ppt",
  "text/csv": "csv",
  "text/plain": "txt",
};
const MAX_BYTES = 20 * 1024 * 1024;

/** Add a file (multipart) or a link to a project or one of its comments. */
export async function addProjectAttachment(
  formData: FormData,
): Promise<ThreadSaveResult> {
  const user = await me();
  if (!user) return { ok: false, message: "No access to Marketing OS." };
  const projectId = String(formData.get("projectId") ?? "");
  const commentId = String(formData.get("commentId") ?? "") || null;
  const kind = String(formData.get("kind") ?? "");
  if (!projectId) return { ok: false, message: "Missing project id." };
  const uploadedBy = user.name?.trim() || null;

  if (kind === "LINK") {
    const url = String(formData.get("url") ?? "").trim();
    if (!/^https?:\/\/.+/i.test(url))
      return { ok: false, message: "Enter a valid http(s) link." };
    const name =
      String(formData.get("name") ?? "").trim() ||
      url.replace(/^https?:\/\//i, "").slice(0, 80);
    const row = await prisma.projectAttachment.create({
      data: { projectId, commentId, kind: "LINK", url, name, uploadedBy },
      select: { id: true },
    });
    revalidatePath("/marketing-os/projects");
    return { ok: true, id: row.id };
  }

  // FILE
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, message: "Choose a file." };
  const ext = MIME_EXT[file.type];
  if (!ext)
    return {
      ok: false,
      message:
        "Unsupported file — use PDF, Excel, Word, CSV, an image, or a link.",
    };
  if (file.size > MAX_BYTES)
    return { ok: false, message: "File is too large (max 20 MB)." };

  let uploaded: { url: string; key: string } | null = null;
  try {
    const key = `marketing-os/projects/${projectId}/${randomUUID()}.${ext}`;
    const buf = Buffer.from(await file.arrayBuffer());
    const url = await uploadObject(key, buf);
    if (!url) return { ok: false, message: "Could not store the file." };
    uploaded = { url, key };
    const row = await prisma.projectAttachment.create({
      data: {
        projectId,
        commentId,
        kind: "FILE",
        url,
        name: file.name || `file.${ext}`,
        mime: file.type,
        storageKey: key,
        uploadedBy,
      },
      select: { id: true },
    });
    await logAudit("mos_project_attach", projectId, { kind: "file" }).catch(
      () => {},
    );
    revalidatePath("/marketing-os/projects");
    return { ok: true, id: row.id };
  } catch {
    if (uploaded) await deleteObject(uploaded.key).catch(() => {});
    return { ok: false, message: "Could not add the file — please try again." };
  }
}

export async function deleteProjectAttachmentAction(
  id: string,
): Promise<ThreadSaveResult> {
  if (!(await me()))
    return { ok: false, message: "No access to Marketing OS." };
  if (!id) return { ok: false, message: "Missing attachment id." };
  const row = await prisma.projectAttachment.findUnique({
    where: { id },
    select: { storageKey: true },
  });
  await prisma.projectAttachment.deleteMany({ where: { id } });
  if (row?.storageKey) await deleteObject(row.storageKey).catch(() => {});
  revalidatePath("/marketing-os/projects");
  return { ok: true };
}
