import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Sparkles } from "lucide-react";

import { ApprovalsView } from "@/components/marketing-os/approvals-view";
import { AssetsView } from "@/components/marketing-os/assets-view";
import { BudgetView } from "@/components/marketing-os/budget-view";
import { CalendarView } from "@/components/marketing-os/calendar-view";
import { ContentView } from "@/components/marketing-os/content-view";
import { DeadlinesView } from "@/components/marketing-os/deadlines-view";
import { ProjectsView } from "@/components/marketing-os/projects-view";
import { UnitsView } from "@/components/marketing-os/units-view";
import { WorkloadView } from "@/components/marketing-os/workload-view";
import { MOS_MODULES } from "@/lib/marketing-os/data";

export const dynamic = "force-dynamic";

/** Views that are fully built; others show the "next phase" placeholder. */
const BUILT: Record<string, () => React.ReactElement> = {
  budget: BudgetView,
  projects: ProjectsView,
  calendar: CalendarView,
  deadlines: DeadlinesView,
  content: ContentView,
  approvals: ApprovalsView,
  workload: WorkloadView,
  units: UnitsView,
  assets: AssetsView,
};

/**
 * Marketing OS sub-view. Built modules (budget, projects, …) render their real
 * view from the shared sample data layer; the rest show a tasteful placeholder
 * that states their purpose and the live source they will read from. An unknown
 * view 404s.
 */
export default function MarketingOsView({
  params,
}: {
  params: { view: string };
}) {
  const mod = MOS_MODULES.find((m) => m.view === params.view);
  if (!mod) notFound();

  const Icon = mod.icon;
  const Built = BUILT[mod.view];

  return (
    <div
      className={
        Built ? "mx-auto max-w-6xl space-y-6" : "mx-auto max-w-4xl space-y-6"
      }
    >
      <div>
        <Link
          href="/marketing-os"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Marketing OS
        </Link>
        <h2 className="mt-2 flex items-center gap-2 text-2xl font-semibold tracking-tight text-foreground">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-teal/10 text-brand-teal">
            <Icon className="h-5 w-5" />
          </span>
          {mod.label}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{mod.blurb}</p>
      </div>

      {Built ? (
        <Built />
      ) : (
        <div className="rounded-card border border-dashed border-glass-border bg-glass-strong p-8 text-center shadow-soft backdrop-blur">
          <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]">
            <Sparkles className="h-5 w-5" />
          </span>
          <p className="mt-3 text-sm font-semibold text-foreground">
            This view lands in the next phase
          </p>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
            The layout and navigation are in place. When built, it will read
            from{" "}
            <span className="font-medium text-foreground">{mod.source}</span> —
            until then the Marketing OS foundation (access, menu and the shared
            data layer) is live and ready to render it.
          </p>
        </div>
      )}

      {Built && (
        <p className="text-xs text-muted-foreground">
          Sample data · live source:{" "}
          <span className="font-medium text-foreground">{mod.source}</span>.
        </p>
      )}
    </div>
  );
}
