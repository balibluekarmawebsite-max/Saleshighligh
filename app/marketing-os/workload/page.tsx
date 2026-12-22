import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Users } from "lucide-react";

import { WorkloadBoard } from "@/components/marketing-os/workload-board";
import { canAccessMosSection, getCurrentUser } from "@/lib/auth-helpers";
import { todayYmd } from "@/lib/marketing-os/calendar";
import {
  listTeamMembers,
  listWorkloadAtoms,
} from "@/lib/marketing-os/workload-data";

export const dynamic = "force-dynamic";

/**
 * Team Workload — a LIVE lens over the Project Database + team roster. Each
 * person's load is their open tasks weighted by project priority (High 3 /
 * Medium 2 / Low 1); utilisation = load ÷ a capacity you set per person, so
 * over-allocation and spare capacity are visible at a glance. Drill into anyone
 * to see exactly what's on their plate, spot unassigned work, and rebalance.
 * Its own route so it isn't handled by the sample-data [view] placeholder.
 */
export default async function WorkloadPage() {
  if (!canAccessMosSection(await getCurrentUser(), "workload"))
    redirect("/marketing-os");

  const [atoms, members] = await Promise.all([
    listWorkloadAtoms(),
    listTeamMembers(),
  ]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <Link
          href="/marketing-os"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Marketing Project Board
        </Link>
        <h2 className="mt-2 flex items-center gap-2 text-2xl font-semibold tracking-tight text-foreground">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-teal/10 text-brand-teal">
            <Users className="h-5 w-5" />
          </span>
          Team Workload
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Who&apos;s loaded and who has capacity — built live from project and
          task assignments. Set each person&apos;s capacity, drill into their
          plate, and catch work that has no owner.
        </p>
      </div>

      <WorkloadBoard initial={{ atoms, members, today: todayYmd() }} />
    </div>
  );
}
