/**
 * Server-only helper: turn an uploaded spreadsheet (.xlsx / .xls / .csv) into
 * plain CSV text so the existing text-based AI extractors can read it, exactly
 * as if the user had pasted the table. Keeps SheetJS (xlsx) on the server (it is
 * externalised for the client), so uploaders can accept Excel files without
 * bundling xlsx into the browser.
 */

import * as XLSX from "xlsx";

/** True when an attachment looks like a spreadsheet / CSV rather than an image. */
export function isSpreadsheetUpload(
  mediaType: string | null | undefined,
  name: string | null | undefined,
): boolean {
  const mt = (mediaType ?? "").toLowerCase();
  if (
    mt.includes("spreadsheet") ||
    mt.includes("excel") ||
    mt === "text/csv" ||
    mt === "application/csv" ||
    mt === "text/tab-separated-values"
  ) {
    return true;
  }
  return /\.(xlsx|xlsm|xls|csv|tsv)$/.test((name ?? "").toLowerCase());
}

/**
 * Decode a base64 spreadsheet / CSV and render every non-empty sheet as CSV
 * text. Multiple sheets are separated by a `# <sheet name>` header. Throws if
 * the bytes can't be parsed as a workbook.
 */
export function spreadsheetToText(base64: string): string {
  const buf = Buffer.from(base64, "base64");
  const wb = XLSX.read(buf, { type: "buffer" });
  const parts: string[] = [];
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;
    const csv = XLSX.utils.sheet_to_csv(ws, { blankrows: false }).trim();
    if (!csv) continue;
    parts.push(wb.SheetNames.length > 1 ? `# ${sheetName}\n${csv}` : csv);
  }
  return parts.join("\n\n").trim();
}
