"use server";

import { revalidatePath } from "next/cache";

import { logAudit } from "@/lib/audit";
import { canEditProperty, getCurrentUser } from "@/lib/auth-helpers";
import { periodToDate } from "@/lib/dashboard-data";
import { prisma } from "@/lib/prisma";

export interface CreatePeriodResult {
  ok: boolean;
  period?: string;
  created?: boolean;
  message?: string;
}

const PERIOD_RE = /^\d{4}-\d{2}$/;

/** Validate a "YYYY-MM" string and return its UTC first-of-month Date, or null. */
function validPeriod(period: string): Date | null {
  if (!PERIOD_RE.test(period)) return null;
  const d = periodToDate(period);
  if (Number.isNaN(d.getTime())) return null;
  // Round-trip guard: rejects impossible months (e.g. "2026-13").
  return d.toISOString().slice(0, 7) === period ? d : null;
}

/**
 * Create an empty DRAFT report period so a new month appears in the picker and
 * can be filled in (import or manual entry). Editor/Admin only, per property.
 *
 * Idempotent: if the month already exists it is returned untouched — this never
 * clobbers data, so it is safe to click on an existing month.
 */
export async function createReportPeriod(
  propertyCode: string,
  period: string,
): Promise<CreatePeriodResult> {
  const code = String(propertyCode ?? "").toUpperCase();

  const me = await getCurrentUser();
  if (!canEditProperty(me, code)) {
    return {
      ok: false,
      message: "You don't have permission to add a month for this property.",
    };
  }

  const date = validPeriod(period);
  if (!date) return { ok: false, message: "Pick a valid month." };

  const property = await prisma.property.findUnique({
    where: { code },
    select: { id: true },
  });
  if (!property) return { ok: false, message: `Unknown property "${code}".` };

  const existing = await prisma.reportPeriod.findUnique({
    where: { propertyId_period: { propertyId: property.id, period: date } },
    select: { id: true },
  });
  if (existing) {
    return {
      ok: true,
      period,
      created: false,
      message: "That month already exists — opening it.",
    };
  }

  await prisma.reportPeriod.create({
    data: { propertyId: property.id, period: date, status: "DRAFT" },
  });
  await logAudit("period.create", `${code} ${period}`);

  // Refresh the shell so the new month shows in the picker everywhere.
  revalidatePath("/dashboard", "layout");

  return { ok: true, period, created: true };
}
