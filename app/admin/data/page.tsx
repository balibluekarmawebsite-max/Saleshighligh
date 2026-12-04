import { ManualEntryManager } from "@/components/admin/manual-entry-manager";
import { PROPERTIES } from "@/lib/constants";
import { canEditProperty, getCurrentUser } from "@/lib/auth-helpers";

export const dynamic = "force-dynamic";

export default async function ManualEntryPage() {
  const me = await getCurrentUser();
  if (me?.role !== "ADMIN" && me?.role !== "EDITOR") {
    return (
      <div className="mx-auto max-w-2xl rounded-lg border border-border bg-card p-8 text-center">
        <p className="font-medium text-foreground">Restricted</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Manual Entry is available to editors and admins.
        </p>
      </div>
    );
  }

  const editable = PROPERTIES.filter((p) => canEditProperty(me, p.code)).map(
    (p) => ({
      code: p.code,
      name: p.name,
    }),
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-foreground">
          Manual Entry
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Type a month&rsquo;s figures straight into the report, or paste /
          screenshot them and let the AI read them in — the same assistant used
          across the dashboard. Everything is saved exactly like an Excel import
          (per property &amp; month), and a <strong>FINAL</strong> period is
          locked. Saving a month that doesn&rsquo;t exist yet creates it as a
          draft.
        </p>
      </div>

      {editable.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          You don&rsquo;t have edit access to any property yet. Ask an admin to
          assign one under Admin → Users.
        </div>
      ) : (
        <ManualEntryManager properties={editable} />
      )}
    </div>
  );
}
