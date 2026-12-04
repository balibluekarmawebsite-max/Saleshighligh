"use server";

import { revalidatePath } from "next/cache";

import { logAudit } from "@/lib/audit";
import { canAccessMosSection, getCurrentUser } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { todayYmd } from "@/lib/marketing-os/calendar";
import {
  type AdsActual,
  type BudgetPlanDraft,
  type BudgetPlanRow,
} from "@/lib/marketing-os/budget";
import { extractBudgetPlan } from "@/lib/marketing-os/budget-ai";
import {
  budgetMonths,
  listAdsActuals,
  listBudgetPlans,
} from "@/lib/marketing-os/budget-data";
import type { GroqImage } from "@/lib/weekly/groq";

async function requireAccess(): Promise<boolean> {
  return canAccessMosSection(await getCurrentUser(), "budget");
}

export interface BudgetResult {
  ok: boolean;
  error?: string;
  plans?: BudgetPlanRow[];
  ads?: AdsActual[];
  months?: string[];
  today?: string;
}

/** Load planned budget + live ad actuals + the months that have data. */
export async function listBudgetAction(): Promise<BudgetResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Budget." };
  const [plans, ads] = await Promise.all([listBudgetPlans(), listAdsActuals()]);
  return {
    ok: true,
    plans,
    ads,
    months: budgetMonths(plans, ads),
    today: todayYmd(),
  };
}

function monthToDate(month: string): Date {
  return new Date(`${month}-01T00:00:00.000Z`);
}

export interface SaveBudgetResult {
  ok: boolean;
  error?: string;
  saved?: number;
  plans?: BudgetPlanRow[];
}

/**
 * Upsert a month's planned budget. A line with planned <= 0 and no manual
 * actual is removed, so clearing a cell deletes it.
 */
export async function saveBudgetPlanAction(input: {
  month: string;
  lines: BudgetPlanDraft[];
}): Promise<SaveBudgetResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Budget." };
  if (!/^\d{4}-\d{2}$/.test(input.month))
    return { ok: false, error: "Invalid month." };
  const period = monthToDate(input.month);

  const ops = input.lines.map((l) => {
    const planned = Math.max(0, Math.round(l.planned || 0));
    const actual = l.actual === null ? null : Math.max(0, Math.round(l.actual));
    const where = {
      period_unit_channel: { period, unit: l.unit, channel: l.channel },
    };
    if (planned <= 0 && actual === null) {
      return prisma.marketingBudgetPlan.deleteMany({
        where: { period, unit: l.unit, channel: l.channel },
      });
    }
    return prisma.marketingBudgetPlan.upsert({
      where,
      create: {
        period,
        unit: l.unit,
        channel: l.channel,
        planned,
        actual,
      },
      update: { planned, actual },
    });
  });

  await prisma.$transaction(ops);
  await logAudit("mos_budget_plan", input.month, {
    lines: input.lines.length,
  }).catch(() => {});
  revalidatePath("/marketing-os/budget");
  revalidatePath("/marketing-os/budget/plan");
  return {
    ok: true,
    saved: input.lines.length,
    plans: await listBudgetPlans(),
  };
}

export interface ExtractBudgetResult {
  ok: boolean;
  error?: string;
  lines?: BudgetPlanDraft[];
}

/** AI-read a pasted budget table / screenshot into plan drafts. */
export async function extractBudgetAction(input: {
  text?: string | null;
  image?: GroqImage | null;
}): Promise<ExtractBudgetResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Budget." };
  const r = await extractBudgetPlan(input);
  return r.ok ? { ok: true, lines: r.lines } : { ok: false, error: r.error };
}
