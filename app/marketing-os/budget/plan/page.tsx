import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, Wallet } from "lucide-react";

import { BudgetPlanner } from "@/components/marketing-os/budget-planner";
import { canAccessMosSection, getCurrentUser } from "@/lib/auth-helpers";
import { todayYmd } from "@/lib/marketing-os/calendar";
import {
  budgetMonths,
  listAdsActuals,
  listBudgetPlans,
} from "@/lib/marketing-os/budget-data";

export const dynamic = "force-dynamic";

/**
 * Budget Planner — upload / enter the PLANNED marketing budget per month ×
 * business unit × channel. Paste a table or screenshot and let AI fill the
 * grid, or add lines by hand. Ad channels (Meta / Google / OpenAI) get their
 * actual spend from the Digital Ads dashboard automatically, so here you set
 * planned for everything and a manual actual only for non-ad channels.
 */
export default async function BudgetPlannerPage() {
  if (!canAccessMosSection(await getCurrentUser(), "budget"))
    redirect("/marketing-os");

  const [plans, ads] = await Promise.all([listBudgetPlans(), listAdsActuals()]);
  const months = budgetMonths(plans, ads);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <Link
          href="/marketing-os/budget"
          className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Budget Dashboard
        </Link>
        <h2 className="mt-2 flex items-center gap-2 text-2xl font-semibold tracking-tight text-foreground">
          <span className="flex h-9 w-9 items-center justify-center rounded-md bg-brand-teal/10 text-brand-teal">
            <Wallet className="h-5 w-5" />
          </span>
          Budget Planner
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Upload or enter the planned budget by unit and channel. This is the
          plan the dashboard compares against real spend.
        </p>
      </div>

      <BudgetPlanner initial={{ plans, months, today: todayYmd() }} />
    </div>
  );
}
