"use client";

import { useState } from "react";
import { Loader2, UploadCloud } from "lucide-react";

import {
  importArrivalWorkbookAction,
  type ArrivalImportResult,
} from "@/app/admin/analytics-import/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Upload a VHP Arrival Guest workbook and load it into the Arrival fact table. */
export function ArrivalWorkbookUploader() {
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<ArrivalImportResult | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setPending(true);
    setResult(null);
    try {
      setResult(await importArrivalWorkbookAction(fd));
    } catch (err) {
      setResult({ ok: false, message: err instanceof Error ? err.message : "Upload failed." });
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <form onSubmit={onSubmit} className="space-y-4 rounded-lg border border-border bg-card p-5">
        <div className="space-y-1.5">
          <label htmlFor="file" className="text-sm font-medium text-foreground">
            Arrival Guest workbook (.xlsx)
          </label>
          <input
            id="file"
            name="file"
            type="file"
            accept=".xlsx,.xls"
            required
            className="block w-full text-sm text-muted-foreground file:mr-3 file:rounded-md file:border-0 file:bg-secondary file:px-3 file:py-2 file:text-sm file:font-medium file:text-foreground hover:file:bg-accent"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="fallbackProperty" className="text-sm font-medium text-foreground">
            Fallback property <span className="font-normal text-muted-foreground">(for sheets with no property in the name)</span>
          </label>
          <select
            id="fallbackProperty"
            name="fallbackProperty"
            defaultValue=""
            className="block w-full rounded-md border border-border bg-background px-3 py-2 text-sm"
          >
            <option value="">None — skip unlabelled sheets</option>
            <option value="BKDS">BKDS — Seminyak</option>
            <option value="BKDU">BKDU — Ubud</option>
            <option value="BKV">BKV — Village</option>
          </select>
        </div>

        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UploadCloud className="mr-2 h-4 w-4" />}
          {pending ? "Importing…" : "Upload & import"}
        </Button>
      </form>

      {result && (
        <div
          className={cn(
            "rounded-lg border p-4 text-sm",
            result.ok
              ? "border-variance-positive/30 bg-variance-positive/5"
              : "border-variance-negative/30 bg-variance-negative/5",
          )}
        >
          <p className="font-medium text-foreground">{result.message}</p>
          {(result.offered != null || result.rowsSeen != null) && (
            <p className="mt-1 text-muted-foreground">
              {result.rowsSeen != null && <>Rows seen: {result.rowsSeen.toLocaleString()} · </>}
              {result.offered != null && <>parsed: {result.offered.toLocaleString()} · </>}
              {result.created != null && <>new: {result.created.toLocaleString()} · </>}
              {result.skippedDuplicates != null && <>already present: {result.skippedDuplicates.toLocaleString()}</>}
              {result.range?.start && <> · span {result.range.start} → {result.range.end}</>}
            </p>
          )}
          {result.sheets && result.sheets.length > 0 && (
            <details className="mt-3">
              <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                Per-sheet detail ({result.sheets.length})
              </summary>
              <div className="mt-2 max-h-64 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-muted-foreground">
                      <th className="py-1 pr-3 font-medium">Sheet</th>
                      <th className="py-1 pr-3 font-medium">Property</th>
                      <th className="py-1 pr-3 text-right font-medium">Kept</th>
                      <th className="py-1 text-right font-medium">Skipped</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.sheets.map((s) => (
                      <tr key={s.sheet} className="border-t border-border/40">
                        <td className="py-1 pr-3 font-mono">{s.sheet}</td>
                        <td className="py-1 pr-3">{s.property ?? "—"}</td>
                        <td className="py-1 pr-3 text-right tabular-nums">{s.kept}</td>
                        <td className="py-1 text-right tabular-nums">{s.skipped}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
