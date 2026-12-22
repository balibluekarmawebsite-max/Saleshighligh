import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Wallet } from "lucide-react";

import { BudgetDashboard } from "@/components/marketing-os/budget-dashboard";
import { canAccessMosSection, getCurrentUser } from "@/lib/auth-helpers";
import { todayYmd } from "@/lib/marketing-os/calendar";
import {
  budgetMonths,
  listAdsActuals,
  listBudgetPlans,
} from "@/lib/marketing-os/budget-data";

export const dynamic = "force-dynamic";

/**
 * Budget Dashboard — planned vs actual spend by channel, unit and month. Planned
 * comes from the Budget Planner; actual ad spend is pulled live from the Digital
 * Ads data (AdsPerformance), with manual actuals for non-ad channels. Its own
 * route so it isn't handled by the sample-data [view] placeholder.
 */
export default async function BudgetPage() {
  if (!canAccessMosSection(await getCurrentUser(), "budget"))
    redirect("/marketing-os");

  const [plans, ads] = await Promise.all([listBudgetPlans(), listAdsActuals()]);
  const months = budgetMonths(plans, ads);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <Link
            href="/marketing-os"
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Marketing Project Board
          </Link>
          <h2 className="mt-2 flex items-center gap-2 text-2xl font-semibold tracking-tight text-foreground">
            <span className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-teal/10 text-brand-teal">
              <Wallet className="h-5 w-5" />
            </span>
            Budget Dashboard
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Planned vs spent by channel, by unit and by month — with ad spend
            pulled live from the Digital Ads dashboard.
          </p>
        </div>
      </div>

      <BudgetDashboard initial={{ plans, ads, months, today: todayYmd() }} />
    </div>
  );
}
