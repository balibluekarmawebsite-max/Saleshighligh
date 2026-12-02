"use server";

import { randomUUID } from "node:crypto";

import { revalidatePath } from "next/cache";

import { logAudit } from "@/lib/audit";
import { type AppUser, canAccessQr, getCurrentUser } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { generateCode, normalizeTargetUrl } from "@/lib/qr/code";
import { invalidateQrCache } from "@/lib/qr/resolve";
import { deleteObject, uploadObject } from "@/lib/storage";

export interface QrActionResult {
  ok: boolean;
  message?: string;
  id?: string;
}

const PDF_MIME = "application/pdf";
const IMG_MIME = ["image/png", "image/jpeg", "image/webp"];
// 8 MB, deliberately under Next's 10 MB server-action body limit so the whole
// multipart request (file + boundaries + the type/title fields) fits — otherwise
// Next rejects the request before this handler runs and the friendly size
// message below becomes unreachable. Matches the influencer-upload precedent.
const FILE_MAX_BYTES = 8 * 1024 * 1024;
const EXT: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/** Every write re-checks access (server actions aren't covered by the layout gate). */
async function requireQr(): Promise<
  { user: AppUser } | { error: QrActionResult }
> {
  const user = await getCurrentUser();
  if (!canAccessQr(user)) {
    return {
      error: { ok: false, message: "You don't have access to the QR module." },
    };
  }
  return { user: user! };
}

function isUniqueViolation(e: unknown): boolean {
  return (
    !!e &&
    typeof e === "object" &&
    "code" in e &&
    (e as { code?: unknown }).code === "P2002"
  );
}

/** A fresh code not already in the DB (the unique constraint is the real guard). */
async function mintCode(): Promise<string> {
  for (let i = 0; i < 6; i++) {
    const code = generateCode(8);
    const taken = await prisma.qrCode.findUnique({
      where: { code },
      select: { id: true },
    });
    if (!taken) return code;
  }
  return generateCode(12); // astronomically unlikely to collide
}

/**
 * Create a QR code from a URL, PDF, or image. Mints a short code, stores an
 * uploaded file via local storage, and writes the QrCode row. On any failure the
 * uploaded file is cleaned up. Shared pool, so createdById is only for audit.
 */
export async function createQrCode(
  formData: FormData,
): Promise<QrActionResult> {
  const gate = await requireQr();
  if ("error" in gate) return gate.error;
  const { user } = gate;

  const type = String(formData.get("type") ?? "").toUpperCase();
  const title = String(formData.get("title") ?? "").trim();
  if (!title) return { ok: false, message: "A title is required." };
  if (!["URL", "PDF", "IMAGE"].includes(type))
    return { ok: false, message: "Choose a QR type." };

  let targetUrl: string | null = null;
  let fileData: { buf: Buffer; ext: string; name: string } | null = null;

  if (type === "URL") {
    targetUrl = normalizeTargetUrl(String(formData.get("targetUrl") ?? ""));
    if (!targetUrl)
      return { ok: false, message: "Enter a valid http(s) link." };
  } else {
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0)
      return { ok: false, message: "Choose a file to upload." };
    const okType =
      type === "PDF" ? file.type === PDF_MIME : IMG_MIME.includes(file.type);
    if (!okType) {
      return {
        ok: false,
        message:
          type === "PDF"
            ? "Upload a PDF file."
            : "Upload a PNG, JPG or WebP image.",
      };
    }
    if (file.size > FILE_MAX_BYTES)
      return { ok: false, message: "File is too large (max 8 MB)." };
    fileData = {
      buf: Buffer.from(await file.arrayBuffer()),
      ext: EXT[file.type] ?? "bin",
      name: (file.name || "file").slice(0, 200),
    };
  }

  const code = await mintCode();
  // Open mode's synthetic admin ("system") is not a real User row — store null.
  const createdById = user.id === "system" ? null : user.id;

  let uploaded: { url: string; key: string } | null = null;
  try {
    if (fileData) {
      // Stored under a generated name (never the user's filename) + a random UUID.
      const key = `qr/${code}/${randomUUID()}.${fileData.ext}`;
      const url = await uploadObject(key, fileData.buf);
      if (!url) return { ok: false, message: "Could not store the file." };
      uploaded = { url, key };
    }

    const row = await prisma.qrCode.create({
      data: {
        code,
        type: type as "URL" | "PDF" | "IMAGE",
        title,
        targetUrl,
        fileUrl: uploaded?.url ?? null,
        fileKey: uploaded?.key ?? null,
        fileName: fileData?.name ?? null,
        createdById,
      },
      select: { id: true },
    });

    await logAudit("qr.create", title, { code, type });
    invalidateQrCache(code);
    revalidatePath("/qr");
    return { ok: true, id: row.id };
  } catch (e) {
    if (uploaded) await deleteObject(uploaded.key).catch(() => {});
    if (isUniqueViolation(e))
      return { ok: false, message: "Code collision — please try again." };
    return {
      ok: false,
      message: "Could not create the QR code — please try again.",
    };
  }
}

/** Activate / pause a code (a paused code's /q/<code> returns 404). */
export async function setQrActive(
  id: string,
  active: boolean,
): Promise<QrActionResult> {
  const gate = await requireQr();
  if ("error" in gate) return gate.error;
  let code: string;
  try {
    const row = await prisma.qrCode.update({
      where: { id },
      data: { isActive: active },
      select: { code: true },
    });
    code = row.code;
  } catch {
    return { ok: false, message: "Could not update the code." };
  }
  await logAudit("qr.set_active", id, { active });
  invalidateQrCache(code);
  revalidatePath("/qr");
  revalidatePath(`/qr/${id}`);
  return { ok: true };
}

/** Delete a code and its stored file. */
export async function deleteQrCode(id: string): Promise<QrActionResult> {
  const gate = await requireQr();
  if ("error" in gate) return gate.error;
  const row = await prisma.qrCode.findUnique({
    where: { id },
    select: { fileKey: true, title: true, code: true },
  });
  if (!row) return { ok: false, message: "QR code not found." };
  await prisma.qrCode.delete({ where: { id } });
  if (row.fileKey) await deleteObject(row.fileKey).catch(() => {});
  await logAudit("qr.delete", row.title, { id });
  invalidateQrCache(row.code);
  revalidatePath("/qr");
  return { ok: true };
}
