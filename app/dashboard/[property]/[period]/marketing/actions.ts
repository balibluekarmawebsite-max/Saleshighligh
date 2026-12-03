"use server";

import { revalidatePath } from "next/cache";

import { canEditProperty, getCurrentUser } from "@/lib/auth-helpers";
import { runMonthlyAdsSync } from "@/lib/sales/ads-monthly-sync";
import { extractOtaRankingMatrix } from "@/lib/sales/ota-ranking-ai";
import {
  saveOtaRankingMatrix,
  saveOtaRankings,
} from "@/lib/sales/ota-ranking-import";
import {
  normalizeMonthlyRankings,
  normalizeRankings,
  type MonthlyRankingRow,
  type NormalRankingRow,
  type RawMonthlyRankingRow,
  type RawRankingRow,
} from "@/lib/sales/ota-ranking-logic";

export interface MarketingActionResult {
  ok: boolean;
  message: string;
}

/** Editor/admin: pull this month's Digital Ads & ROAS from the ads dashboard API. */
export async function syncMonthlyAdsAction(input: {
  property: string;
  period: string;
}): Promise<MarketingActionResult> {
  const user = await getCurrentUser();
  if (!canEditProperty(user, input.property)) {
    return {
      ok: false,
      message: "You don't have edit access to this property.",
    };
  }
  const r = await runMonthlyAdsSync({
    property: input.property,
    period: input.period,
    uploadedBy: user?.email ?? null,
  });
  if (r.body.ok)
    revalidatePath(`/dashboard/${input.property}/${input.period}/marketing`);
  return r.body.ok
    ? { ok: true, message: r.body.message }
    : { ok: false, message: r.body.error };
}

export interface OtaExtractResult {
  ok: boolean;
  error?: string;
  /** Single snapshot → fill the one-month form. */
  rankings?: NormalRankingRow[];
  /** Multi-month matrix → offer a backfill of the whole history. */
  months?: MonthlyRankingRow[];
  monthsCount?: number;
  periodSpan?: { from: string; to: string };
}

/**
 * Editor/admin: AI-read OTA ranking from pasted text or a screenshot (preview
 * only — nothing is written). Reads the input as a multi-month matrix first; if
 * it finds 2+ months it returns them for a backfill, otherwise it falls back to
 * a single-platform snapshot that fills the current month's form.
 */
export async function extractOtaRankingAction(input: {
  property: string;
  text?: string | null;
  imageBase64?: string | null;
  imageMediaType?: string | null;
}): Promise<OtaExtractResult> {
  const user = await getCurrentUser();
  if (!canEditProperty(user, input.property)) {
    return { ok: false, error: "You don't have edit access to this property." };
  }
  const image =
    input.imageBase64 && input.imageMediaType
      ? { data: input.imageBase64, mediaType: input.imageMediaType }
      : null;

  const r = await extractOtaRankingMatrix({ text: input.text, image });
  if (!r.ok) return { ok: false, error: r.error };

  const { rows: monthly, months } = normalizeMonthlyRankings(r.rows);
  if (months.length >= 2) {
    return {
      ok: true,
      months: monthly,
      monthsCount: months.length,
      periodSpan: {
        from: months[0] ?? "",
        to: months[months.length - 1] ?? "",
      },
    };
  }

  // 0–1 month detected → treat as a single snapshot for the current-month form.
  const { rows: snapshot } = normalizeRankings(r.rows as RawRankingRow[]);
  if (snapshot.length === 0) {
    return {
      ok: false,
      error:
        "No ranking rows could be read from that input — check the format and try again.",
    };
  }
  return { ok: true, rankings: snapshot };
}

/** Editor/admin: backfill OTA rankings across many months from a matrix read. */
export async function saveOtaRankingMatrixAction(input: {
  property: string;
  period: string;
  months: RawMonthlyRankingRow[];
}): Promise<MarketingActionResult> {
  const user = await getCurrentUser();
  if (!canEditProperty(user, input.property)) {
    return {
      ok: false,
      message: "You don't have edit access to this property.",
    };
  }
  const r = await saveOtaRankingMatrix({
    property: input.property,
    rows: input.months,
    uploadedBy: user?.email ?? null,
  });
  if (r.ok) {
    // Refresh the marketing page (trend + cards) and the shell (new months in the picker).
    revalidatePath(`/dashboard/${input.property}/${input.period}/marketing`);
    revalidatePath("/dashboard", "layout");
  }
  return { ok: r.ok, message: r.message };
}

/** Editor/admin: save OTA ranking rows for the period (one recorded month).
 * Rows arrive as raw strings and are parsed server-side (locale-aware). */
export async function saveOtaRankingAction(input: {
  property: string;
  period: string;
  rankings: RawRankingRow[];
}): Promise<MarketingActionResult> {
  const user = await getCurrentUser();
  if (!canEditProperty(user, input.property)) {
    return {
      ok: false,
      message: "You don't have edit access to this property.",
    };
  }
  const r = await saveOtaRankings({
    property: input.property,
    period: input.period,
    rankings: input.rankings,
    source: "manual-or-ai",
    uploadedBy: user?.email ?? null,
  });
  if (r.ok)
    revalidatePath(`/dashboard/${input.property}/${input.period}/marketing`);
  return { ok: r.ok, message: r.message };
}
