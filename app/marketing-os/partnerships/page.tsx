import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Handshake } from "lucide-react";

import { PartnershipsBoard } from "@/components/marketing-os/partnerships-board";
import { canAccessMosSection, getCurrentUser } from "@/lib/auth-helpers";

export const dynamic = "force-dynamic";

/**
 * Partnership — the live register of Blue Karma's external collaborations
 * (influencers, media/PR, brands, vendors, venues, travel trade). Each entry
 * carries the signed agreement + supporting files, the units it serves, who on
 * the team manages it, and a validity window that drives renewal alerts. Backed
 * by the partnerships table.
 */
export default async function PartnershipsPage() {
  if (!canAccessMosSection(await getCurrentUser(), "partnerships"))
    redirect("/marketing-os");
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <Link
          href="/marketing-os"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Marketing Project Board
        </Link>
        <h2 className="mt-2 flex items-center gap-2 text-2xl font-semibold tracking-tight text-foreground">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-teal/10 text-brand-teal">
            <Handshake className="h-5 w-5" />
          </span>
          Partnership
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Every live partnership — influencers, media &amp; PR, brands, vendors,
          venues and travel trade — with its signed agreement, the units it
          serves, who manages it, and a validity window so renewals never slip.
        </p>
      </div>

      <PartnershipsBoard />
    </div>
  );
}
