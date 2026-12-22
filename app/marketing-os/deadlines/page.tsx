import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ListChecks } from "lucide-react";

import { DeadlinesBoard } from "@/components/marketing-os/deadlines-board";
import { canAccessMosSection, getCurrentUser } from "@/lib/auth-helpers";
import { todayYmd } from "@/lib/marketing-os/calendar";
import { listRawDeadlines } from "@/lib/marketing-os/deadlines-data";
import { listProjectTimelines } from "@/lib/marketing-os/timelines-data";

export const dynamic = "force-dynamic";

/**
 * Deadlines & Follow-ups — a LIVE lens over the Project Database. Every project
 * with a due date and every open task with a due date rolls up into Overdue /
 * Due today / Next 7 days / Later relative to the real server date; BLOCKED and
 * AT_RISK projects surface as "waiting on someone". Tick tasks done, filter by
 * owner / unit, regroup, and nudge owners — all without leaving the page. Its
 * own route so it isn't handled by the sample-data [view] placeholder.
 */
export default async function DeadlinesPage() {
  if (!canAccessMosSection(await getCurrentUser(), "deadlines"))
    redirect("/marketing-os");

  const [raw, timelines, today] = await Promise.all([
    listRawDeadlines(),
    listProjectTimelines(),
    Promise.resolve(todayYmd()),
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
            <ListChecks className="h-5 w-5" />
          </span>
          Deadlines &amp; Follow-ups
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Overdue, due today, due this week, and what&apos;s waiting on someone
          — derived live from project and task due dates. Tick tasks done,
          filter by owner or unit, and nudge the person in charge.
        </p>
      </div>

      <DeadlinesBoard initial={{ raw, timelines, today }} />
    </div>
  );
}
