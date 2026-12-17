import { ArrivalWorkbookUploader } from "@/components/analytics/arrival-workbook-uploader";
import { getCurrentUser } from "@/lib/auth-helpers";

export const dynamic = "force-dynamic";

export default async function AnalyticsImportPage() {
  const me = await getCurrentUser();
  if (me?.role !== "ADMIN" && me?.role !== "EDITOR") {
    return (
      <div className="mx-auto max-w-2xl rounded-lg border border-border bg-card p-8 text-center">
        <p className="font-medium text-foreground">Restricted</p>
        <p className="mt-1 text-sm text-muted-foreground">Arrival Analytics Import is visible to editors and admins.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          Marketing Analytics — Arrival List Import
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Upload VHP&rsquo;s <strong>Arrival Guest</strong> workbook (the multi-sheet .xlsx, one sheet per
          month/property). Each reservation is parsed — columns matched by header name, dates read raw with per-sheet
          locale detection, agents classified into channels — and loaded into the Marketing Analytics fact table.
          Imports are <strong>idempotent</strong>: re-uploading the same file adds only new reservations, so a monthly
          top-up or a full back-fill are both safe. This is the same compile the scraper feed uses
          (<code>/api/analytics/arrivals</code>).
        </p>
      </div>

      <ArrivalWorkbookUploader />
    </div>
  );
}
