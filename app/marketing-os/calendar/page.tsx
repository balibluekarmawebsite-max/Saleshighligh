import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, CalendarRange } from "lucide-react";

import { MarketingCalendar } from "@/components/marketing-os/marketing-calendar";
import { canAccessMosSection, getCurrentUser } from "@/lib/auth-helpers";
import { thisMonth } from "@/lib/marketing-os/calendar";

export const dynamic = "force-dynamic";

/**
 * Marketing Calendar — the first LIVE Marketing OS module. Group-wide timeline
 * of content, campaigns, events, influencer visits, holidays and deadlines,
 * with month navigation, click-a-day to add, an AI importer and list/table
 * views. Backed by the marketing_events table. Has its own route so it isn't
 * handled by the sample-data [view] placeholder.
 */
export default async function MarketingCalendarPage() {
  if (!canAccessMosSection(await getCurrentUser(), "calendar"))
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
            <CalendarRange className="h-5 w-5" />
          </span>
          Marketing Calendar
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Content, campaigns, events, influencer visits, holidays and deadlines
          on one timeline. Click a day to add an event, import a list with AI,
          or switch between month, list and table views.
        </p>
      </div>

      <MarketingCalendar initialMonth={thisMonth()} />
    </div>
  );
}
