"use server";

import { revalidatePath } from "next/cache";
import { Prisma, WeeklyReportStatus } from "@prisma/client";

import { canEditProperty, getCurrentUser, isAdmin } from "@/lib/auth-helpers";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { NARRATIVE_MODEL } from "@/lib/weekly/ai-prompts";
import {
  ACTION_PLAN_CATEGORIES,
  ALL_TEXT_BLOCKS,
  OVERVIEW_BLOCKS,
  SOCIAL_NARRATIVE_BLOCKS,
  isLockedStatus,
} from "@/lib/weekly/editor-data";
import { saveAnnualActuals } from "@/lib/weekly/annual-actual";
import { saveAnnualBudget } from "@/lib/weekly/annual-budget";
import { saveAnnualLastYear } from "@/lib/weekly/annual-lastyear";
import { enqueueWeeklyScrapeJobs, isScrapeQueueConfigured } from "@/lib/weekly/jobs";
import { syncOwnerChannelMixIntoReport } from "@/lib/weekly/owner-channel-mix-sync";
import { carryForwardManualSections, syncReportSources } from "@/lib/weekly/weekly-sync-run";
import { weekMeta } from "@/lib/weekly/week";

export interface ActionResult {
  ok: boolean;
  message?: string;
}

const STATUSES = Object.values(WeeklyReportStatus) as string[];

async function findReport(propertyCode: string, week: string) {
  return prisma.weeklyReport.findFirst({
    where: { property: { code: propertyCode }, endDate: new Date(`${week}T00:00:00.000Z`) },
    select: { id: true, status: true, propertyId: true, year: true },
  });
}

/** Save all 7 Section A overview blocks for a week. (useFormState signature.) */
export async function saveOverview(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const property = String(formData.get("property") ?? "").toUpperCase();
  const week = String(formData.get("week") ?? "");
  const user = await getCurrentUser();
  if (!canEditProperty(user, property)) {
    return { ok: false, message: `You don't have edit access to ${property}.` };
  }
  const report = await findReport(property, week);
  if (!report) return { ok: false, message: "Report not found." };
  if (isLockedStatus(report.status)) {
    return { ok: false, message: "This report is approved/locked — reopen it to edit." };
  }

  await prisma.$transaction(
    // Only touch blocks the form actually submitted — some blocks (e.g. ROAS,
    // which is integration-fed) render no textarea, so skipping absent fields
    // avoids clobbering their stored value.
    OVERVIEW_BLOCKS.flatMap((def, i) => {
      if (!formData.has(`block_${def.key}`)) return [];
      const body = String(formData.get(`block_${def.key}`) ?? "").trim();
      return [
        prisma.weeklyOverviewBlock.upsert({
          where: { reportWeekId_key: { reportWeekId: report.id, key: def.key } },
          update: { heading: def.heading, body: body || null, aiDraft: false },
          create: {
            reportWeekId: report.id,
            key: def.key,
            heading: def.heading,
            body: body || null,
            aiDraft: false,
            sortOrder: i,
          },
        }),
      ];
    }),
  );

  await logAudit("weekly_overview_save", `${property} ${week}`, {});
  revalidatePath(`/weekly/${property}/${week}/editor`);
  return { ok: true, message: "Saved." };
}

/** Section H — save the Overall Highlights / Strength / Weakness blocks. */
export async function saveSocialNarrative(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const property = String(formData.get("property") ?? "").toUpperCase();
  const week = String(formData.get("week") ?? "");
  const guard = await authReportForWrite(property, week);
  if ("error" in guard) return guard.error;

  await prisma.$transaction(
    SOCIAL_NARRATIVE_BLOCKS.map((def) => {
      const body = String(formData.get(`block_${def.key}`) ?? "").trim();
      return prisma.weeklyOverviewBlock.upsert({
        where: { reportWeekId_key: { reportWeekId: guard.id, key: def.key } },
        update: { heading: def.heading, body: body || null, aiDraft: false },
        create: {
          reportWeekId: guard.id,
          key: def.key,
          heading: def.heading,
          body: body || null,
          aiDraft: false,
          sortOrder: ALL_TEXT_BLOCKS.findIndex((b) => b.key === def.key),
        },
      });
    }),
  );

  await logAudit("weekly_social_narrative_save", `${property} ${week}`, {});
  revalidatePath(`/weekly/${property}/${week}/editor`);
  return { ok: true, message: "Saved." };
}

/**
 * Save a single Section A overview block from the AI drafting flow. Marks the
 * block as `aiDraft` when the text is still the model's output (not yet edited
 * by a human), records a `WeeklyAiDraft` provenance row, and audits the save.
 */
export async function saveWeeklyOverviewBlock(input: {
  property: string;
  week: string;
  key: string;
  body: string;
  aiGenerated: boolean;
}): Promise<ActionResult> {
  const property = input.property.toUpperCase();
  const week = input.week;
  const def = ALL_TEXT_BLOCKS.find((b) => b.key === input.key);
  if (!def) return { ok: false, message: "Unknown section." };

  const user = await getCurrentUser();
  if (!canEditProperty(user, property)) {
    return { ok: false, message: `You don't have edit access to ${property}.` };
  }
  const report = await findReport(property, week);
  if (!report) return { ok: false, message: "Report not found." };
  if (isLockedStatus(report.status)) {
    return { ok: false, message: "This report is approved/locked — reopen it to edit." };
  }

  const body = input.body.trim();
  if (!body) return { ok: false, message: "Nothing to save." };

  await prisma.weeklyOverviewBlock.upsert({
    where: { reportWeekId_key: { reportWeekId: report.id, key: def.key } },
    update: { heading: def.heading, body, aiDraft: input.aiGenerated },
    create: {
      reportWeekId: report.id,
      key: def.key,
      heading: def.heading,
      body,
      aiDraft: input.aiGenerated,
      sortOrder: ALL_TEXT_BLOCKS.indexOf(def),
    },
  });

  await prisma.weeklyAiDraft.create({
    data: {
      reportWeekId: report.id,
      section: "overview",
      fieldKey: def.key,
      mode: input.aiGenerated ? "ai" : "edited",
      model: NARRATIVE_MODEL,
      output: body,
      status: "saved",
      userId: user && user.id !== "system" ? user.id : null,
    },
  });

  await logAudit("weekly_ai_block_save", `${property} ${week}`, {
    block: def.key,
    ai: input.aiGenerated,
  });
  revalidatePath(`/weekly/${property}/${week}/editor`);
  return { ok: true, message: input.aiGenerated ? "Saved as AI draft." : "Saved." };
}

/** Advance or reopen a report's status. (Plain form-action signature.) */
export async function setStatus(formData: FormData): Promise<void> {
  const property = String(formData.get("property") ?? "").toUpperCase();
  const week = String(formData.get("week") ?? "");
  const target = String(formData.get("target") ?? "");
  const user = await getCurrentUser();
  if (!canEditProperty(user, property) || !STATUSES.includes(target)) return;

  const report = await findReport(property, week);
  if (!report) return;

  // Approving, exporting, or changing a locked report requires an admin.
  const sensitive =
    target === "APPROVED" || target === "EXPORTED" || isLockedStatus(report.status);
  if (sensitive && !isAdmin(user)) return;

  await prisma.weeklyReport.update({
    where: { id: report.id },
    data: {
      status: target as WeeklyReportStatus,
      lockedAt: target === "APPROVED" ? new Date() : isLockedStatus(target) ? undefined : null,
      exportedAt: target === "EXPORTED" ? new Date() : undefined,
    },
  });

  await logAudit("weekly_status", `${property} ${week}`, { status: target });
  revalidatePath(`/weekly/${property}/${week}/editor`);
  revalidatePath(`/weekly/${property}/${week}/reports`);
}

const str = (v: unknown): string | null => {
  const s = (v ?? "").toString().trim();
  return s === "" ? null : s;
};
const int = (v: unknown): number | null => {
  const s = (v ?? "").toString().trim().replace(/[,\s]/g, "");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? Math.round(n) : null;
};

/** Replace all rows for one Department Inputs section. (useFormState signature.) */
/**
 * Editor sections whose content is often identical across all three units, so
 * the editor can fill one and copy it to the others (see the "Copy to units"
 * control). Deliberately excludes property-specific sections (Sales Activity,
 * Social metrics, Action Plans).
 */
// NOTE: not exported — a "use server" module may only export async functions,
// so this stays a module-private const (used by saveSection below).
const COPYABLE_SECTIONS = new Set<string>([
  "sales",
  "graphic_design",
  "marketing",
  "ecommerce",
  "sm_marketing",
  "marketing_outsider",
  "digital_marketing",
  "trainings",
]);

/**
 * Replace-all write of ONE editor section's rows into a report, inside a
 * transaction. Returns how many rows were written. This is the single write
 * path for every section the Department/Section editors save, so saving a
 * section and copying it to another unit stay byte-for-byte identical.
 */
async function applyWeeklySectionRows(
  tx: Prisma.TransactionClient,
  rid: string,
  sectionId: string,
  rows: Record<string, string>[],
): Promise<number> {
  switch (sectionId) {
    case "sales":
    case "ecommerce":
    case "sm_marketing":
    case "marketing":
    case "marketing_outsider":
    case "digital_marketing":
    case "graphic_design": {
      await tx.weeklyActivity.deleteMany({ where: { reportWeekId: rid, department: sectionId } });
      const data = rows
        .filter((r) => str(r.title))
        .map((r, i) => ({
          reportWeekId: rid,
          department: sectionId,
          dateLabel: str(r.dateLabel),
          title: str(r.title),
          notes: str(r.notes),
          sortOrder: i,
        }));
      if (data.length) await tx.weeklyActivity.createMany({ data });
      return data.length;
    }
    case "social": {
      await tx.weeklySocialMetric.deleteMany({ where: { reportWeekId: rid } });
      const data = rows
        .filter((r) => str(r.metricKey))
        .map((r, i) => ({
          reportWeekId: rid,
          platform: str(r.platform) ?? "Instagram",
          metricKey: str(r.metricKey) as string,
          lastWeek: int(r.lastWeek),
          thisWeek: int(r.thisWeek),
          sortOrder: i,
        }));
      if (data.length) await tx.weeklySocialMetric.createMany({ data });
      return data.length;
    }
    case "trainings": {
      await tx.weeklyTraining.deleteMany({ where: { reportWeekId: rid } });
      const data = rows
        .filter((r) => str(r.topic))
        .map((r, i) => ({
          reportWeekId: rid,
          dateLabel: str(r.dateLabel),
          topic: str(r.topic) as string,
          duration: str(r.duration),
          trainer: str(r.trainer),
          participants: str(r.participants),
          sortOrder: i,
        }));
      if (data.length) await tx.weeklyTraining.createMany({ data });
      return data.length;
    }
    case "action_plans": {
      const data = rows
        .filter((r) => str(r.plan))
        .map((r, i) => ({
          reportWeekId: rid,
          category: str(r.category),
          plan: str(r.plan) as string,
          startLabel: str(r.startLabel),
          deadlineLabel: str(r.deadlineLabel),
          remark: str(r.remark),
          sortOrder: i,
        }));
      // Replace only the categories present in this submission, so a save
      // here (the Department Inputs page) never wipes a category that was
      // entered through the per-category editor — matching saveActionPlanCategory.
      const cats = Array.from(new Set(data.map((d) => d.category)));
      const nonNull = cats.filter((c): c is string => c != null);
      const orClauses: Prisma.WeeklyActionPlanWhereInput[] = [];
      if (nonNull.length > 0) orClauses.push({ category: { in: nonNull } });
      if (cats.includes(null)) orClauses.push({ category: null });
      if (orClauses.length > 0) {
        await tx.weeklyActionPlan.deleteMany({ where: { reportWeekId: rid, OR: orClauses } });
      }
      if (data.length) await tx.weeklyActionPlan.createMany({ data });
      return data.length;
    }
    default:
      throw new Error(`Unknown section: ${sectionId}`);
  }
}

export async function saveSection(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const property = String(formData.get("property") ?? "").toUpperCase();
  const week = String(formData.get("week") ?? "");
  const sectionId = String(formData.get("sectionId") ?? "");
  const user = await getCurrentUser();
  if (!canEditProperty(user, property)) {
    return { ok: false, message: `You don't have edit access to ${property}.` };
  }
  const report = await findReport(property, week);
  if (!report) return { ok: false, message: "Report not found." };
  if (isLockedStatus(report.status)) {
    return { ok: false, message: "This report is approved/locked — reopen it to edit." };
  }

  let rows: Record<string, string>[];
  try {
    const parsed: unknown = JSON.parse(String(formData.get("rows") ?? "[]"));
    rows = Array.isArray(parsed) ? (parsed as Record<string, string>[]) : [];
  } catch {
    return { ok: false, message: "Could not read the rows." };
  }

  const rid = report.id;
  let written = 0;
  await prisma.$transaction(async (tx) => {
    written = await applyWeeklySectionRows(tx, rid, sectionId, rows);
  });

  await logAudit("weekly_section_save", `${property} ${week}`, { section: sectionId });
  revalidatePath(`/weekly/${property}/${week}/departments`);

  // "Copy to other units": when the editor asks (intent=copy), replicate the
  // just-saved rows into the SAME section + week of the selected sibling
  // properties — for sections whose content is the group-wide (identical across
  // units). Each target is independently auth-checked and skipped (never
  // failed) when it can't receive the copy, so one blocked unit doesn't abort
  // the others.
  if (COPYABLE_SECTIONS.has(sectionId) && String(formData.get("intent") ?? "") === "copy") {
    const targets = [...new Set(formData.getAll("targets").map((t) => String(t).toUpperCase()))]
      .filter((c) => c && c !== property);
    if (targets.length === 0) {
      return { ok: true, message: "Saved. Pick at least one unit to copy to." };
    }
    if (written === 0) {
      return { ok: true, message: "Saved. Nothing to copy — add at least one row first." };
    }

    const copied: string[] = [];
    const skipped: string[] = [];
    for (const code of targets) {
      // The whole per-target body is guarded, so an infrastructure error (e.g.
      // findReport hitting a transient DB blip) on one unit only skips that
      // unit — it never aborts the remaining targets or the already-saved
      // source. Business skips (no access / no report / locked) short-circuit
      // the same way.
      try {
        if (!canEditProperty(user, code)) { skipped.push(`${code} (no access)`); continue; }
        const tgt = await findReport(code, week);
        if (!tgt) { skipped.push(`${code} (no report yet)`); continue; }
        if (isLockedStatus(tgt.status)) { skipped.push(`${code} (locked)`); continue; }
        await prisma.$transaction((tx) => applyWeeklySectionRows(tx, tgt.id, sectionId, rows));
        copied.push(code);
        await logAudit("weekly_section_copy", `${property}→${code} ${week}`, { section: sectionId, rows: written }).catch(() => {});
        revalidatePath(`/weekly/${code}/${week}/departments`);
        revalidatePath(`/weekly/${code}/${week}/editor`);
      } catch {
        // A throw after the write committed (copied already recorded) is
        // swallowed here; the copy still happened, so don't double-report it.
        if (!copied.includes(code)) skipped.push(`${code} (error)`);
      }
    }

    let message = "Saved.";
    if (copied.length) message += ` Copied to ${copied.join(", ")}.`;
    if (skipped.length) message += ` Skipped ${skipped.join(", ")}.`;
    return { ok: true, message };
  }

  return { ok: true, message: "Saved." };
}

/** Position of an Action Plan category in the fixed order (unknown/blank last). */
function actionPlanRank(category: string | null): number {
  const i = category ? (ACTION_PLAN_CATEGORIES as readonly string[]).indexOf(category) : -1;
  return i === -1 ? ACTION_PLAN_CATEGORIES.length : i;
}

/**
 * Section J — save ONE Action Plan category on its own. The wipe is scoped to
 * that single category (null-safe), so a save never clears the plans of another
 * category a different owner is responsible for — no cross-category overwrite.
 * (useFormState signature.)
 */
export async function saveActionPlanCategory(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const property = String(formData.get("property") ?? "").toUpperCase();
  const week = String(formData.get("week") ?? "");
  const guard = await authReportForWrite(property, week);
  if ("error" in guard) return guard.error;
  const rows = parseRows(formData);
  if (!rows) return { ok: false, message: "Could not read the rows." };

  // The category this card owns ("" → stored as null/uncategorized).
  const category = str(formData.get("category"));
  const base = actionPlanRank(category) * 100;
  const data = rows
    .filter((r) => str(r.plan))
    .map((r, i) => ({
      reportWeekId: guard.id,
      category,
      plan: str(r.plan) as string,
      startLabel: str(r.startLabel),
      deadlineLabel: str(r.deadlineLabel),
      remark: str(r.remark),
      sortOrder: base + i,
    }));

  await prisma.$transaction(async (tx) => {
    // `category` may be null — Prisma matches `category: null` as IS NULL, so the
    // uncategorized bucket is scoped correctly too.
    await tx.weeklyActionPlan.deleteMany({ where: { reportWeekId: guard.id, category } });
    if (data.length) await tx.weeklyActionPlan.createMany({ data });
  });

  await logAudit("weekly_action_plan_save", `${property} ${week}`, {
    category: category ?? "(uncategorized)",
    rows: data.length,
  });
  revalidatePath(`/weekly/${property}/${week}/editor`);
  return { ok: true, message: "Saved." };
}

/** Money / decimal string → number (strips thousands separators). */
const money = (v: unknown): number | null => {
  const s = (v ?? "").toString().trim().replace(/[,\s]/g, "");
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
};

/** Percent input (e.g. "77.0") → stored occupancy fraction (0.77), 4 dp. */
const occFrac = (v: unknown): number | null => {
  const s = (v ?? "").toString().trim().replace(/[%\s]/g, "");
  if (s === "") return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.round((n / 100) * 10000) / 10000;
};

/** Shared write guard: edit access, report exists, not locked. */
async function authReportForWrite(
  property: string,
  week: string,
): Promise<{ error: ActionResult } | { id: string; propertyId: string; year: number }> {
  const user = await getCurrentUser();
  if (!canEditProperty(user, property)) {
    return { error: { ok: false, message: `You don't have edit access to ${property}.` } };
  }
  const report = await findReport(property, week);
  if (!report) return { error: { ok: false, message: "Report not found." } };
  if (isLockedStatus(report.status)) {
    return { error: { ok: false, message: "This report is approved/locked — reopen it to edit." } };
  }
  return { id: report.id, propertyId: report.propertyId, year: report.year };
}

function parseRows(formData: FormData, field = "rows"): Record<string, string>[] | null {
  try {
    const parsed: unknown = JSON.parse(String(formData.get(field) ?? "[]"));
    return Array.isArray(parsed) ? (parsed as Record<string, string>[]) : [];
  } catch {
    return null;
  }
}

/** Section B — replace the 12-month Actual/Budget/LY grid. */
export async function saveMonthlyStats(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const property = String(formData.get("property") ?? "").toUpperCase();
  const week = String(formData.get("week") ?? "");
  const guard = await authReportForWrite(property, week);
  if ("error" in guard) return guard.error;
  const rows = parseRows(formData);
  if (!rows) return { ok: false, message: "Could not read the rows." };

  // Section B now edits ACTUALS only (RN, occupancy, ARR, revenue). These are a
  // FIXED yearly reference (WeeklyActual, keyed by property + year), so one
  // year's actuals show on every week of that year. Budget and Last Year are
  // separate fixed annual references managed on the "Budget & Last Year" page
  // (WeeklyBudget / WeeklyLastYear), so a weekly save never touches them.
  const statData = rows
    .map((r) => ({
      month: Number(r.month),
      rnSold: int(r.rnSold),
      occActual: occFrac(r.occActual),
      arrActual: money(r.arrActual),
      revActual: money(r.revActual),
    }))
    .filter((r) => Number.isInteger(r.month) && r.month >= 1 && r.month <= 12);

  // Replace-all for the year: the grid is the authoritative year editor, so a
  // month blanked here is cleared (merge:false), whereas imports merge.
  const saved = await saveAnnualActuals(guard.propertyId, guard.year, statData, undefined, {
    merge: false,
  });

  await logAudit("weekly_monthly_save", `${property} ${week}`, { rows: saved });
  revalidatePath(`/weekly/${property}/${week}/editor`);
  return { ok: true, message: "Saved." };
}

/**
 * Budget & Last Year — replace the FIXED annual references for a property +
 * year. Both are set once and shared across every weekly report of that year,
 * so this is keyed by (property, year), NOT by a specific week. Occupancy is
 * entered as a percent in both grids.
 */
export async function saveAnnualBaseline(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const property = String(formData.get("property") ?? "").toUpperCase();
  const year = Number(formData.get("year"));
  const user = await getCurrentUser();
  if (!canEditProperty(user, property)) {
    return { ok: false, message: `You don't have edit access to ${property}.` };
  }
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return { ok: false, message: "Invalid year." };
  }
  const prop = await prisma.property.findUnique({ where: { code: property }, select: { id: true } });
  if (!prop) return { ok: false, message: "Property not found." };

  const budget = parseRows(formData, "budget");
  const lastyear = parseRows(formData, "lastyear");
  if (!budget || !lastyear) return { ok: false, message: "Could not read the rows." };

  const toInputs = (src: Record<string, string>[]) =>
    src
      .map((r) => ({
        month: Number(r.month),
        occFraction: occFrac(r.occ),
        arr: money(r.arr),
        revenue: money(r.revenue),
      }))
      .filter((r) => Number.isInteger(r.month) && r.month >= 1 && r.month <= 12);

  // Budget + Last Year in one transaction so a failure can't leave one updated
  // and the other stale.
  await prisma.$transaction(async (tx) => {
    await saveAnnualBudget(prop.id, year, toInputs(budget), tx);
    await saveAnnualLastYear(prop.id, year, toInputs(lastyear), tx);
  });

  await logAudit("weekly_baseline_save", `${property} ${year}`, {
    budget: budget.length,
    lastyear: lastyear.length,
  });
  // Baseline feeds every week of the year — refresh the whole property subtree.
  revalidatePath(`/weekly/${property}`, "layout");
  return { ok: true, message: "Saved." };
}

/** Section C — replace the weekly market-segment production grid. */
export async function saveSegments(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const property = String(formData.get("property") ?? "").toUpperCase();
  const week = String(formData.get("week") ?? "");
  const guard = await authReportForWrite(property, week);
  if ("error" in guard) return guard.error;
  const rows = parseRows(formData);
  if (!rows) return { ok: false, message: "Could not read the rows." };

  const data = rows
    .filter((r) => str(r.label))
    .map((r, i) => ({
      reportWeekId: guard.id,
      label: str(r.label) as string,
      segmentGroup: str(r.segmentGroup),
      rnSold: int(r.rnSold),
      grossRevenue: money(r.grossRevenue),
      sortOrder: i,
    }));

  await prisma.$transaction(async (tx) => {
    await tx.weeklySegmentProduction.deleteMany({ where: { reportWeekId: guard.id } });
    if (data.length) await tx.weeklySegmentProduction.createMany({ data });
  });

  // Section C feeds the owner Channel Mix — regenerate it so the owner view
  // stays in step with agent production (best-effort; self-guards on empty).
  if (data.length) await syncOwnerChannelMixIntoReport(guard.id);

  await logAudit("weekly_segments_save", `${property} ${week}`, { rows: data.length });
  revalidatePath(`/weekly/${property}/${week}/editor`);
  return { ok: true, message: "Saved." };
}

/** Section D — replace the rate-code / promotion production grid. */
/** Section C sub-section — replace all Repeater Guest production rows. */
export async function saveRepeaters(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const property = String(formData.get("property") ?? "").toUpperCase();
  const week = String(formData.get("week") ?? "");
  const guard = await authReportForWrite(property, week);
  if ("error" in guard) return guard.error;
  const rows = parseRows(formData);
  if (!rows) return { ok: false, message: "Could not read the rows." };

  const data = rows
    .filter((r) => str(r.label))
    .map((r, i) => ({
      reportWeekId: guard.id,
      label: str(r.label) as string,
      rnSold: int(r.rnSold),
      grossRevenue: money(r.grossRevenue),
      sortOrder: i,
    }));

  await prisma.$transaction(async (tx) => {
    await tx.weeklyRepeaterProduction.deleteMany({ where: { reportWeekId: guard.id } });
    if (data.length) await tx.weeklyRepeaterProduction.createMany({ data });
  });

  await logAudit("weekly_repeaters_save", `${property} ${week}`, { rows: data.length });
  revalidatePath(`/weekly/${property}/${week}/editor`);
  return { ok: true, message: "Saved." };
}

/** Section C sub-section — replace all Stayed Guest per Segment rows. */
export async function saveStayedSegments(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const property = String(formData.get("property") ?? "").toUpperCase();
  const week = String(formData.get("week") ?? "");
  const guard = await authReportForWrite(property, week);
  if ("error" in guard) return guard.error;
  const rows = parseRows(formData);
  if (!rows) return { ok: false, message: "Could not read the rows." };

  const data = rows
    .filter((r) => str(r.label))
    .map((r, i) => ({
      reportWeekId: guard.id,
      label: str(r.label) as string,
      rnSold: int(r.rnSold),
      grossRevenue: money(r.grossRevenue),
      sortOrder: i,
    }));

  await prisma.$transaction(async (tx) => {
    await tx.weeklyStayedSegmentProduction.deleteMany({ where: { reportWeekId: guard.id } });
    if (data.length) await tx.weeklyStayedSegmentProduction.createMany({ data });
  });

  await logAudit("weekly_stayed_segments_save", `${property} ${week}`, { rows: data.length });
  revalidatePath(`/weekly/${property}/${week}/editor`);
  return { ok: true, message: "Saved." };
}

export async function saveRateCodes(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const property = String(formData.get("property") ?? "").toUpperCase();
  const week = String(formData.get("week") ?? "");
  const guard = await authReportForWrite(property, week);
  if ("error" in guard) return guard.error;
  const rows = parseRows(formData);
  if (!rows) return { ok: false, message: "Could not read the rows." };

  const data = rows
    .filter((r) => str(r.label))
    .map((r, i) => ({
      reportWeekId: guard.id,
      label: str(r.label) as string,
      rnSold: int(r.rnSold),
      grossRevenue: money(r.grossRevenue),
      sortOrder: i,
    }));

  await prisma.$transaction(async (tx) => {
    await tx.weeklyRateCodeProduction.deleteMany({ where: { reportWeekId: guard.id } });
    if (data.length) await tx.weeklyRateCodeProduction.createMany({ data });
  });

  await logAudit("weekly_ratecodes_save", `${property} ${week}`, { rows: data.length });
  revalidatePath(`/weekly/${property}/${week}/editor`);
  return { ok: true, message: "Saved." };
}

/** Sections E/F — replace one year's channel room-night grid (other years kept). */
export async function saveChannels(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const property = String(formData.get("property") ?? "").toUpperCase();
  const week = String(formData.get("week") ?? "");
  const year = Number(formData.get("year"));
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    return { ok: false, message: "Invalid year." };
  }
  const guard = await authReportForWrite(property, week);
  if ("error" in guard) return guard.error;
  const rows = parseRows(formData);
  if (!rows) return { ok: false, message: "Could not read the rows." };

  const m = (v: unknown): number => int(v) ?? 0;
  const seen = new Set<string>();
  const data = rows
    .filter((r) => {
      const label = str(r.sourceLabel);
      if (!label || seen.has(label)) return false;
      seen.add(label);
      return true;
    })
    .map((r, i) => ({
      reportWeekId: guard.id,
      year,
      sourceLabel: str(r.sourceLabel) as string,
      jan: m(r.jan), feb: m(r.feb), mar: m(r.mar), apr: m(r.apr),
      may: m(r.may), jun: m(r.jun), jul: m(r.jul), aug: m(r.aug),
      sep: m(r.sep), oct: m(r.oct), nov: m(r.nov), dec: m(r.dec),
      sortOrder: i,
    }));

  await prisma.$transaction(async (tx) => {
    await tx.weeklyChannelRn.deleteMany({ where: { reportWeekId: guard.id, year } });
    if (data.length) await tx.weeklyChannelRn.createMany({ data });
  });

  await logAudit("weekly_channels_save", `${property} ${week}`, { year, rows: data.length });
  revalidatePath(`/weekly/${property}/${week}/editor`);
  return { ok: true, message: "Saved." };
}

/** Section H — replace one platform's social metrics (other platforms kept). */
export async function saveWeeklySocial(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const property = String(formData.get("property") ?? "").toUpperCase();
  const week = String(formData.get("week") ?? "");
  const platform = str(formData.get("platform")) ?? "Instagram";
  const guard = await authReportForWrite(property, week);
  if ("error" in guard) return guard.error;
  const rows = parseRows(formData);
  if (!rows) return { ok: false, message: "Could not read the rows." };

  const data = rows
    .filter((r) => str(r.metricKey) && (int(r.lastWeek) != null || int(r.thisWeek) != null))
    .map((r, i) => ({
      reportWeekId: guard.id,
      platform,
      metricKey: str(r.metricKey) as string,
      lastWeek: int(r.lastWeek),
      thisWeek: int(r.thisWeek),
      sortOrder: i,
    }));

  await prisma.$transaction(async (tx) => {
    await tx.weeklySocialMetric.deleteMany({ where: { reportWeekId: guard.id, platform } });
    if (data.length) await tx.weeklySocialMetric.createMany({ data });
  });

  await logAudit("weekly_social_save", `${property} ${week}`, { platform, rows: data.length });
  revalidatePath(`/weekly/${property}/${week}/editor`);
  return { ok: true, message: "Saved." };
}

/** Owner Overview — replace both the repeater-guest and channel-mix grids. */
export async function saveOwnerOverview(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const property = String(formData.get("property") ?? "").toUpperCase();
  const week = String(formData.get("week") ?? "");
  const guard = await authReportForWrite(property, week);
  if ("error" in guard) return guard.error;
  const repeaters = parseRows(formData, "repeaters");
  const mix = parseRows(formData, "mix");
  if (!repeaters || !mix) return { ok: false, message: "Could not read the rows." };

  const repData = repeaters
    .filter((r) => str(r.label))
    .map((r, i) => ({
      reportWeekId: guard.id,
      label: str(r.label) as string,
      roomNights: int(r.roomNights),
      revenue: money(r.revenue),
      sortOrder: i,
    }));
  const mixData = mix
    .filter((r) => str(r.label))
    .map((r, i) => ({
      reportWeekId: guard.id,
      label: str(r.label) as string,
      rnSold: int(r.rnSold),
      grossRevenue: money(r.grossRevenue),
      sortOrder: i,
    }));

  await prisma.$transaction(async (tx) => {
    await tx.weeklyOwnerRepeater.deleteMany({ where: { reportWeekId: guard.id } });
    if (repData.length) await tx.weeklyOwnerRepeater.createMany({ data: repData });
    await tx.weeklyOwnerChannelMix.deleteMany({ where: { reportWeekId: guard.id } });
    if (mixData.length) await tx.weeklyOwnerChannelMix.createMany({ data: mixData });
  });

  await logAudit("weekly_owner_save", `${property} ${week}`, {
    repeaters: repData.length,
    mix: mixData.length,
  });
  revalidatePath(`/weekly/${property}/${week}/editor`);
  return { ok: true, message: "Saved." };
}

/** Delete a week's whole report (cascades). Editors for unlocked weeks; admin for locked. */
export async function deleteWeek(formData: FormData): Promise<void> {
  const property = String(formData.get("property") ?? "").toUpperCase();
  const week = String(formData.get("week") ?? "");
  const user = await getCurrentUser();
  if (!canEditProperty(user, property)) return;

  const report = await findReport(property, week);
  if (!report) return;
  if (isLockedStatus(report.status) && !isAdmin(user)) return;

  await prisma.weeklyReport.delete({ where: { id: report.id } });
  await logAudit("weekly_delete", `${property} ${week}`, { status: report.status });
  revalidatePath("/weekly", "layout");
}

/** Create a draft report for a week if it doesn't exist. (Plain form-action.) */
export async function createWeek(formData: FormData): Promise<void> {
  const property = String(formData.get("property") ?? "").toUpperCase();
  const week = String(formData.get("week") ?? "");
  const user = await getCurrentUser();
  if (!canEditProperty(user, property)) return;

  const prop = await prisma.property.findUnique({
    where: { code: property },
    select: { id: true },
  });
  const meta = weekMeta(week);
  if (!prop || !meta) return;

  const existing = await prisma.weeklyReport.findFirst({
    where: { propertyId: prop.id, startDate: meta.startDate },
  });
  if (!existing) {
    const created = await prisma.weeklyReport.create({
      data: {
        propertyId: prop.id,
        startDate: meta.startDate,
        endDate: meta.endDate,
        year: meta.year,
        weekNumber: meta.weekNumber,
        label: meta.label,
        status: "DRAFT",
        ownerId: user && user.id !== "system" ? user.id : null,
      },
      select: { id: true },
    });
    await logAudit("weekly_create", `${property} ${week}`, {});

    // Carry the manual grids (Repeater Guest, Channel Mix, Channel Inside)
    // forward from the previous week so the team only updates the latest month.
    // Best-effort and non-destructive (only seeds empty sections).
    await carryForwardManualSections(created.id, prop.id, meta.startDate);

    // Pre-fill the fresh report with this week's ads + social, exactly like the
    // Friday auto-sync — so the ROAS / Social blocks are populated the moment
    // the report is opened, instead of showing an empty "sync it yourself"
    // state. We await it fully (rather than detaching) so the editor renders
    // with the data already in place and no background writer can later race a
    // manual "Sync now". It is best-effort (never throws) and each external
    // call is independently timeout-bounded — ads via AbortSignal, Metricool
    // per-request — so it cannot hang creation indefinitely. The submit button
    // (CreateWeekButton) shows a pending spinner for the short wait.
    await syncReportSources(created.id, prop.id, property, week).catch(() => {});

    // Queue the VHP scrape jobs (Sections B & C) for the office-PC poller, so a
    // freshly-created report has its PMS data pulled automatically too, not just
    // ads + social. Best-effort; a missing poller just leaves the jobs queued.
    if (isScrapeQueueConfigured()) {
      await enqueueWeeklyScrapeJobs(property, week, {
        requestedById: user && user.id !== "system" ? user.id : null,
      }).catch(() => {});
    }
    revalidatePath(`/weekly/${property}/${week}/editor`);
  }
  revalidatePath(`/weekly/${property}/${week}/reports`);
}
