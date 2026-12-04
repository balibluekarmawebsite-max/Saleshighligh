/**
 * Persist Executive Summary (vs Budget) line items into RevenueSummary for one
 * (property, period). Find-or-create the period (DRAFT; FINAL is locked), upsert
 * one row per department supplied, audit. Only complete lines (actual + budget)
 * are written; a department left out of the form is left untouched in the DB.
 */

import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { normalizeExecForm, type ExecForm } from "@/lib/sales/exec-summary";

const PERIOD_RE = /^\d{4}-\d{2}$/;

class FinalLockError extends Error {}
const FINAL_MSG =
  "This report period is marked FINAL and is locked for editing.";

export interface ExecSummaryImportInput {
  property: string;
  period: string; // YYYY-MM
  form: Partial<ExecForm>;
  source?: string;
  uploadedBy?: string | null;
}

export interface ExecSummaryResult {
  ok: boolean;
  message: string;
  saved?: number;
}

function periodDate(period: string): Date | null {
  if (!PERIOD_RE.test(period)) return null;
  const d = new Date(`${period}-01T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 7) === period ? d : null;
}

export async function saveExecSummary(
  input: ExecSummaryImportInput,
): Promise<ExecSummaryResult> {
  try {
    const code = String(input.property ?? "")
      .trim()
      .toUpperCase();
    if (!code) return { ok: false, message: "property is required." };
    const date = periodDate(String(input.period ?? "").trim());
    if (!date)
      return {
        ok: false,
        message: "period must be a real month in YYYY-MM form.",
      };

    const { rows, skipped } = normalizeExecForm(input.form ?? {});
    if (rows.length === 0) {
      return {
        ok: false,
        message:
          skipped.length > 0
            ? `No complete lines — each line needs both an actual and a budget (incomplete: ${skipped.join(", ")}).`
            : "Nothing to save — fill in at least one line's actual and budget.",
      };
    }

    const property = await prisma.property.findUnique({
      where: { code },
      select: { id: true },
    });
    if (!property) return { ok: false, message: `unknown property "${code}".` };

    await prisma.$transaction(async (tx) => {
      const period = await tx.reportPeriod.upsert({
        where: { propertyId_period: { propertyId: property.id, period: date } },
        create: { propertyId: property.id, period: date, status: "DRAFT" },
        update: {},
        select: { id: true, status: true },
      });
      if (period.status === "FINAL") throw new FinalLockError();

      for (const r of rows) {
        await tx.revenueSummary.upsert({
          where: {
            periodId_department: {
              periodId: period.id,
              department: r.department,
            },
          },
          create: {
            periodId: period.id,
            department: r.department,
            actual: r.actual,
            budget: r.budget,
            lastYear: r.lastYear,
          },
          update: { actual: r.actual, budget: r.budget, lastYear: r.lastYear },
        });
      }
    });

    await logAudit("sales_exec_summary_save", code, {
      period: input.period,
      departments: rows.map((r) => r.department),
      source: input.source ?? null,
    }).catch(() => {});

    const note =
      skipped.length > 0
        ? ` (${skipped.length} incomplete line(s) skipped)`
        : "";
    return {
      ok: true,
      saved: rows.length,
      message: `Executive summary saved — ${rows.length} line item(s) for ${input.period}${note}.`,
    };
  } catch (e) {
    if (e instanceof FinalLockError) return { ok: false, message: FINAL_MSG };
    return {
      ok: false,
      message:
        e instanceof Error
          ? e.message
          : "could not save the executive summary.",
    };
  }
}

/** Read the stored Executive Summary rows (if any) for prefill. */
export async function loadExecSummaryRows(
  property: string,
  period: string,
): Promise<
  | {
      ok: true;
      status: "DRAFT" | "FINAL" | "NONE";
      rows: {
        department: string;
        actual: number;
        budget: number;
        lastYear: number | null;
      }[];
    }
  | { ok: false; message: string }
> {
  const code = String(property ?? "")
    .trim()
    .toUpperCase();
  const date = periodDate(String(period ?? "").trim());
  if (!code || !date)
    return { ok: false, message: "property and a valid period are required." };
  const reportPeriod = await prisma.reportPeriod.findFirst({
    where: { property: { code }, period: date },
    select: {
      status: true,
      revenueSummaries: {
        select: {
          department: true,
          actual: true,
          budget: true,
          lastYear: true,
        },
      },
    },
  });
  if (!reportPeriod) return { ok: true, status: "NONE", rows: [] };
  return {
    ok: true,
    status: reportPeriod.status as "DRAFT" | "FINAL",
    rows: reportPeriod.revenueSummaries.map((r) => ({
      department: r.department,
      actual: Number(r.actual),
      budget: Number(r.budget),
      lastYear: r.lastYear === null ? null : Number(r.lastYear),
    })),
  };
}
