import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Images } from "lucide-react";

import { ContentBoard } from "@/components/marketing-os/content-board";
import { canAccessMosSection, getCurrentUser } from "@/lib/auth-helpers";

export const dynamic = "force-dynamic";

/**
 * Content Pipeline — a LIVE editorial Kanban. One card per post moving Idea →
 * In Progress → Review → Scheduled → Published; drag between stages, add / edit
 * posts, filter by platform / unit / owner, switch to a table, import a plan
 * with AI, and push a dated post onto the Marketing Calendar. Backed by the
 * content_items table; its own route (not the sample [view]).
 */
export default async function ContentPipelinePage() {
  if (!canAccessMosSection(await getCurrentUser(), "content"))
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
            <Images className="h-5 w-5" />
          </span>
          Content Pipeline
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Plan every post from idea to published. Drag cards across stages, add
          or import content, and schedule it onto the calendar.
        </p>
      </div>

      <ContentBoard />
    </div>
  );
}
