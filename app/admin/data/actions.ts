"use server";

import { revalidatePath } from "next/cache";

import { canEditProperty, getCurrentUser } from "@/lib/auth-helpers";
import { execRowsToForm, type ExecForm } from "@/lib/sales/exec-summary";
import { extractExecSummary } from "@/lib/sales/exec-summary-ai";
import {
  loadExecSummaryRows,
  saveExecSummary,
} from "@/lib/sales/exec-summary-import";

export interface ExecLoadResult {
  ok: boolean;
  error?: string;
  status?: "DRAFT" | "FINAL" | "NONE";
  form?: ExecForm;
}

/** Editor/admin: read the stored Executive Summary for (property, period) to prefill the form. */
export async function loadExecSummaryAction(input: {
  property: string;
  period: string;
}): Promise<ExecLoadResult> {
  const user = await getCurrentUser();
  if (!canEditProperty(user, input.property)) {
    return { ok: false, error: "You don't have edit access to this property." };
  }
  const r = await loadExecSummaryRows(input.property, input.period);
  if (!r.ok) return { ok: false, error: r.message };
  return { ok: true, status: r.status, form: execRowsToForm(r.rows) };
}

export interface ExecExtractResult {
  ok: boolean;
  error?: string;
  form?: Partial<ExecForm>;
}

/** Editor/admin: AI-transcribe a pasted/screenshotted summary table (preview only — nothing is written). */
export async function extractExecSummaryAction(input: {
  property: string;
  text?: string | null;
  imageBase64?: string | null;
  imageMediaType?: string | null;
}): Promise<ExecExtractResult> {
  const user = await getCurrentUser();
  if (!canEditProperty(user, input.property)) {
    return { ok: false, error: "You don't have edit access to this property." };
  }
  const image =
    input.imageBase64 && input.imageMediaType
      ? { data: input.imageBase64, mediaType: input.imageMediaType }
      : null;
  const r = await extractExecSummary({ text: input.text, image });
  return r.ok ? { ok: true, form: r.data } : { ok: false, error: r.error };
}

export interface ExecSaveResult {
  ok: boolean;
  message: string;
}

/** Editor/admin: save the Executive Summary line items (RevenueSummary rows). FINAL locked. */
export async function saveExecSummaryAction(input: {
  property: string;
  period: string;
  form: Partial<ExecForm>;
  source?: string;
}): Promise<ExecSaveResult> {
  const user = await getCurrentUser();
  if (!canEditProperty(user, input.property)) {
    return {
      ok: false,
      message: "You don't have edit access to this property.",
    };
  }
  const r = await saveExecSummary({
    property: input.property,
    period: input.period,
    form: input.form,
    source: input.source ?? "manual-or-ai",
    uploadedBy: user?.email ?? null,
  });
  if (r.ok) {
    revalidatePath(`/dashboard/${input.property}/${input.period}/summary`);
    revalidatePath(`/dashboard/${input.property}/${input.period}`);
  }
  return { ok: r.ok, message: r.message };
}
