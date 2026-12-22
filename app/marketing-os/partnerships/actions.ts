"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";

import { logAudit } from "@/lib/audit";
import { canAccessMosSection, getCurrentUser } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { deleteObject, uploadObject } from "@/lib/storage";
import {
  normalizePartnershipDraft,
  type PartnershipDraft,
  type PartnershipRow,
} from "@/lib/marketing-os/partnerships";
import { listPartnerships } from "@/lib/marketing-os/partnerships-data";

async function requireAccess(): Promise<boolean> {
  return canAccessMosSection(await getCurrentUser(), "partnerships");
}

async function meUser() {
  const u = await getCurrentUser();
  return canAccessMosSection(u, "partnerships") ? u : null;
}

/** A @db.Date value (UTC midnight) for a "YYYY-MM-DD", or null. */
function ymdToDate(ymd: string | null): Date | null {
  return ymd ? new Date(`${ymd}T00:00:00.000Z`) : null;
}

export interface PartnershipsResult {
  ok: boolean;
  error?: string;
  partnerships?: PartnershipRow[];
}

/** Load every partnership (soonest-expiry first). */
export async function listPartnershipsAction(): Promise<PartnershipsResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Partnerships." };
  return { ok: true, partnerships: await listPartnerships() };
}

export interface SaveResult {
  ok: boolean;
  message?: string;
  id?: string;
}

function dataFrom(d: PartnershipDraft) {
  return {
    partnerName: d.partnerName,
    title: d.title,
    type: d.type,
    status: d.status,
    units: d.units,
    assigneeIds: d.assigneeIds,
    contactName: d.contactName,
    contactEmail: d.contactEmail,
    contactPhone: d.contactPhone,
    link: d.link,
    description: d.description,
    validFrom: ymdToDate(d.validFrom),
    validUntil: ymdToDate(d.validUntil),
  };
}

/** Create one partnership. */
export async function createPartnershipAction(
  input: PartnershipDraft,
): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Partnerships." };
  const draft = normalizePartnershipDraft(input);
  if (!draft) return { ok: false, message: "A partnership needs a partner name." };
  const row = await prisma.partnership.create({
    data: dataFrom(draft),
    select: { id: true },
  });
  await logAudit("mos_partnership_create", row.id, { type: draft.type }).catch(
    () => {},
  );
  revalidatePath("/marketing-os/partnerships");
  return { ok: true, id: row.id };
}

/** Update one partnership by id. */
export async function updatePartnershipAction(
  input: { id: string } & PartnershipDraft,
): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Partnerships." };
  if (!input.id) return { ok: false, message: "Missing partnership id." };
  const draft = normalizePartnershipDraft(input);
  if (!draft) return { ok: false, message: "A partnership needs a partner name." };
  try {
    await prisma.partnership.update({
      where: { id: input.id },
      data: dataFrom(draft),
    });
  } catch {
    return { ok: false, message: "That partnership no longer exists." };
  }
  await logAudit("mos_partnership_update", input.id, {}).catch(() => {});
  revalidatePath("/marketing-os/partnerships");
  return { ok: true, id: input.id };
}

/** Delete one partnership (and its stored files). */
export async function deletePartnershipAction(id: string): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Partnerships." };
  if (!id) return { ok: false, message: "Missing partnership id." };
  // Remove stored files first, then the row (cascade clears the attachment rows).
  const keys = await prisma.partnershipAttachment.findMany({
    where: { partnershipId: id, kind: "FILE", storageKey: { not: null } },
    select: { storageKey: true },
  });
  await prisma.partnership.deleteMany({ where: { id } });
  for (const k of keys)
    if (k.storageKey) await deleteObject(k.storageKey).catch(() => {});
  await logAudit("mos_partnership_delete", id, {}).catch(() => {});
  revalidatePath("/marketing-os/partnerships");
  return { ok: true };
}

// ── Attachments (agreement + supporting files) ───────────────────────────────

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

/** Delete a prior agreement so there's a single current one. */
async function clearAgreement(partnershipId: string): Promise<void> {
  const prev = await prisma.partnershipAttachment.findMany({
    where: { partnershipId, isAgreement: true },
    select: { id: true, storageKey: true },
  });
  if (prev.length === 0) return;
  await prisma.partnershipAttachment.deleteMany({
    where: { partnershipId, isAgreement: true },
  });
  for (const p of prev)
    if (p.storageKey) await deleteObject(p.storageKey).catch(() => {});
}

/**
 * Add a file (multipart) or a link to a partnership. `isAgreement=true` marks it
 * as the signed agreement / MOU (replacing any prior agreement); otherwise it's a
 * general supporting file.
 */
export async function addPartnershipAttachment(
  formData: FormData,
): Promise<SaveResult> {
  const user = await meUser();
  if (!user) return { ok: false, message: "No access to Partnerships." };
  const partnershipId = String(formData.get("partnershipId") ?? "");
  const kind = String(formData.get("kind") ?? "");
  const isAgreement = String(formData.get("isAgreement") ?? "") === "true";
  if (!partnershipId) return { ok: false, message: "Missing partnership id." };
  const uploadedBy = user.name?.trim() || null;

  if (kind === "LINK") {
    const url = String(formData.get("url") ?? "").trim();
    if (!/^https?:\/\/.+/i.test(url))
      return { ok: false, message: "Enter a valid http(s) link." };
    const name =
      String(formData.get("name") ?? "").trim() ||
      url.replace(/^https?:\/\//i, "").slice(0, 80);
    if (isAgreement) await clearAgreement(partnershipId);
    const row = await prisma.partnershipAttachment.create({
      data: { partnershipId, isAgreement, kind: "LINK", url, name, uploadedBy },
      select: { id: true },
    });
    revalidatePath("/marketing-os/partnerships");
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
    const key = `marketing-os/partnerships/${partnershipId}/${randomUUID()}.${ext}`;
    const buf = Buffer.from(await file.arrayBuffer());
    const url = await uploadObject(key, buf);
    if (!url) return { ok: false, message: "Could not store the file." };
    uploaded = { url, key };
    if (isAgreement) await clearAgreement(partnershipId);
    const row = await prisma.partnershipAttachment.create({
      data: {
        partnershipId,
        isAgreement,
        kind: "FILE",
        url,
        name: file.name || `file.${ext}`,
        mime: file.type,
        storageKey: key,
        uploadedBy,
      },
      select: { id: true },
    });
    await logAudit("mos_partnership_attach", partnershipId, {
      isAgreement,
    }).catch(() => {});
    revalidatePath("/marketing-os/partnerships");
    return { ok: true, id: row.id };
  } catch {
    if (uploaded) await deleteObject(uploaded.key).catch(() => {});
    return { ok: false, message: "Could not add the file — please try again." };
  }
}

/** Delete one attachment (and its stored file). */
export async function deletePartnershipAttachmentAction(
  id: string,
): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Partnerships." };
  if (!id) return { ok: false, message: "Missing attachment id." };
  const row = await prisma.partnershipAttachment.findUnique({
    where: { id },
    select: { storageKey: true },
  });
  await prisma.partnershipAttachment.deleteMany({ where: { id } });
  if (row?.storageKey) await deleteObject(row.storageKey).catch(() => {});
  revalidatePath("/marketing-os/partnerships");
  return { ok: true };
}
