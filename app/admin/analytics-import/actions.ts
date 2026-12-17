"use server";

import { revalidatePath } from "next/cache";

import { applyArrivals } from "@/lib/analytics/apply";
import { parseArrivalWorkbook } from "@/lib/analytics/ingest";
import { toPropertyCode } from "@/lib/analytics/ingest";
import { getCurrentUser, hasRole } from "@/lib/auth-helpers";

export interface ArrivalImportResult {
  ok: boolean;
  message: string;
  created?: number;
  offered?: number;
  skippedDuplicates?: number;
  rowsSeen?: number;
  parseSkipped?: number;
  duplicates?: number;
  sheets?: { sheet: string; property: string | null; kept: number; skipped: number }[];
  range?: { start: string | null; end: string | null };
}

/**
 * ADMIN/EDITOR: parse an uploaded VHP Arrival Guest workbook and load it into the
 * `Arrival` fact table (idempotent — re-uploading the same file adds nothing).
 * A `fallbackProperty` is used only for sheets whose name carries no property
 * token.
 */
export async function importArrivalWorkbookAction(formData: FormData): Promise<ArrivalImportResult> {
  const user = await getCurrentUser();
  if (!hasRole(user, ["ADMIN", "EDITOR"])) return { ok: false, message: "Editors and admins only." };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, message: "Choose a VHP Arrival Guest workbook (.xlsx) to upload." };
  }
  const fallbackProperty = toPropertyCode(formData.get("fallbackProperty")) ?? undefined;

  let parsed;
  try {
    const buf = Buffer.from(await file.arrayBuffer());
    parsed = parseArrivalWorkbook(buf, { fallbackProperty });
  } catch (e) {
    return { ok: false, message: e instanceof Error ? `Couldn't read the workbook: ${e.message}` : "Couldn't read the workbook." };
  }

  if (parsed.records.length === 0) {
    return {
      ok: false,
      message: `No arrivals found across ${parsed.sheets.length} sheet(s). Check this is the VHP Arrival Guest export, or set a fallback property for unlabelled sheets.`,
      rowsSeen: parsed.rowsSeen,
      parseSkipped: parsed.skipped,
      sheets: parsed.sheets.map((s) => ({ sheet: s.sheet, property: s.propertyCode, kept: s.kept, skipped: s.skipped })),
    };
  }

  const result = await applyArrivals(parsed.records, {
    source: "admin-upload",
    fileName: file.name,
    rowsSeen: parsed.rowsSeen,
    rowsSkipped: parsed.skipped,
    uploadedBy: user?.email ?? null,
  });

  if (result.ok) revalidatePath("/analytics", "layout");

  return {
    ok: result.ok,
    message: result.message,
    created: result.created,
    offered: result.offered,
    skippedDuplicates: result.skippedDuplicates,
    rowsSeen: parsed.rowsSeen,
    parseSkipped: parsed.skipped,
    duplicates: parsed.duplicates,
    sheets: parsed.sheets.map((s) => ({ sheet: s.sheet, property: s.propertyCode, kept: s.kept, skipped: s.skipped })),
    range: { start: result.rangeStart, end: result.rangeEnd },
  };
}
