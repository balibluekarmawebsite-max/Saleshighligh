/**
 * Server-only helper: pull the text out of an uploaded PDF so the existing
 * text-based AI extractors can read it, like a pasted table. Uses the system
 * `pdftotext` (poppler) — no npm dependency. If poppler isn't installed, or the
 * PDF is a scan with no text layer, the caller gets a clear error and can fall
 * back to an Excel export or a screenshot.
 */

import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

/** True when an attachment looks like a PDF rather than an image/spreadsheet. */
export function isPdfUpload(
  mediaType: string | null | undefined,
  name: string | null | undefined,
): boolean {
  const mt = (mediaType ?? "").toLowerCase();
  if (mt === "application/pdf" || mt.includes("pdf")) return true;
  return /\.pdf$/.test((name ?? "").toLowerCase());
}

export class PdfToolMissingError extends Error {}

/**
 * Extract text from a base64 PDF via `pdftotext -layout` (column layout kept, so
 * tables survive). Throws PdfToolMissingError when poppler isn't installed, or a
 * plain Error on other failures. Returns "" for a scan with no text layer.
 */
export async function pdfToText(base64: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "acq-pdf-"));
  const file = join(dir, "in.pdf");
  try {
    await writeFile(file, Buffer.from(base64, "base64"));
    const { stdout } = await run(
      "pdftotext",
      ["-layout", "-nopgbrk", "-q", file, "-"],
      { maxBuffer: 16 * 1024 * 1024, timeout: 20_000 },
    );
    return stdout.trim();
  } catch (e) {
    const code = (e as NodeJS.ErrnoException)?.code;
    if (code === "ENOENT") {
      throw new PdfToolMissingError("pdftotext (poppler) is not installed");
    }
    throw e instanceof Error ? e : new Error("pdftotext failed");
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
