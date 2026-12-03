import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Sparkles } from "lucide-react";

import { MOS_MODULES } from "@/lib/marketing-os/data";

export const dynamic = "force-dynamic";

/**
 * Marketing OS sub-view. Phase 1 renders a tasteful placeholder for each module
 * that states its purpose and the live source it will read from; the full
 * interactive views land in later phases. An unknown view 404s.
 */
export default function MarketingOsView({
  params,
}: {
  params: { view: string };
}) {
  const mod = MOS_MODULES.find((m) => m.view === params.view);
  if (!mod) notFound();

  const Icon = mod.icon;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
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

      <div className="rounded-card border border-dashed border-glass-border bg-glass-strong p-8 text-center shadow-soft backdrop-blur">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]">
          <Sparkles className="h-5 w-5" />
        </span>
        <p className="mt-3 text-sm font-semibold text-foreground">
          This view lands in the next phase
        </p>
        <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
          The layout and navigation are in place. When built, it will read from{" "}
          <span className="font-medium text-foreground">{mod.source}</span> —
          until then the Marketing OS foundation (access, menu and the shared
          data layer) is live and ready to render it.
        </p>
      </div>
    </div>
  );
}
