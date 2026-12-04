"use server";

import { revalidatePath } from "next/cache";

import { logAudit } from "@/lib/audit";
import {
  canAccessMosSection,
  getCurrentUser,
  isAdmin,
} from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import {
  decisionToStatus,
  resolveType,
  type ApprovalDraft,
  type ApprovalRow,
  type Decision,
} from "@/lib/marketing-os/approvals";
import { dueToDate, listApprovals } from "@/lib/marketing-os/approvals-data";

async function access() {
  const me = await getCurrentUser();
  return { me, ok: canAccessMosSection(me, "approvals") };
}

function who(me: Awaited<ReturnType<typeof getCurrentUser>>): string {
  return me?.name?.trim() || me?.email || "Unknown";
}

export interface ApprovalsResult {
  ok: boolean;
  error?: string;
  items?: ApprovalRow[];
  /** Whether the current user may record decisions (ADMIN only). */
  canDecide?: boolean;
}

export async function listApprovalsAction(): Promise<ApprovalsResult> {
  const { me, ok } = await access();
  if (!ok) return { ok: false, error: "No access to Approvals." };
  return { ok: true, items: await listApprovals(), canDecide: isAdmin(me) };
}

export interface SaveResult {
  ok: boolean;
  error?: string;
  items?: ApprovalRow[];
}

/** Submit a new request — open to anyone with Approvals access. */
export async function createApprovalAction(
  draft: ApprovalDraft,
): Promise<SaveResult> {
  const { me, ok } = await access();
  if (!ok) return { ok: false, error: "No access to Approvals." };
  if (!draft.title?.trim()) return { ok: false, error: "A title is required." };
  await prisma.approvalRequest.create({
    data: {
      title: draft.title.trim(),
      type: resolveType(draft.type || "Other"),
      submittedBy: who(me),
      unit: draft.unit?.trim() || null,
      note: draft.note?.trim() || null,
      amount:
        draft.amount === null || draft.amount === undefined
          ? null
          : Math.max(0, Math.round(draft.amount)),
      link: draft.link?.trim() || null,
      dueDate: dueToDate(draft.dueDate),
      status: "PENDING",
    },
  });
  await logAudit("mos_approval_submit", draft.title.trim(), {}).catch(() => {});
  revalidatePath("/marketing-os/approvals");
  return { ok: true, items: await listApprovals() };
}

/** Record a decision — ADMIN only. */
export async function decideApprovalAction(input: {
  id: string;
  decision: Decision;
  note?: string | null;
}): Promise<SaveResult> {
  const me = await getCurrentUser();
  if (!isAdmin(me))
    return { ok: false, error: "Only an admin can approve requests." };
  if (!input.id) return { ok: false, error: "Missing id." };
  if (!["approve", "changes", "reject"].includes(input.decision))
    return { ok: false, error: "Invalid decision." };

  await prisma.approvalRequest.update({
    where: { id: input.id },
    data: {
      status: decisionToStatus(input.decision),
      decidedBy: who(me),
      decidedAt: new Date(),
      decisionNote: input.note?.trim() || null,
    },
  });
  await logAudit("mos_approval_decide", input.id, {
    decision: input.decision,
  }).catch(() => {});
  revalidatePath("/marketing-os/approvals");
  return { ok: true, items: await listApprovals() };
}

/** Reopen a changes-requested / rejected item to PENDING (resubmit). */
export async function resubmitApprovalAction(id: string): Promise<SaveResult> {
  const { ok } = await access();
  if (!ok) return { ok: false, error: "No access to Approvals." };
  if (!id) return { ok: false, error: "Missing id." };
  await prisma.approvalRequest.update({
    where: { id },
    data: {
      status: "PENDING",
      decidedBy: null,
      decidedAt: null,
      decisionNote: null,
    },
  });
  revalidatePath("/marketing-os/approvals");
  return { ok: true, items: await listApprovals() };
}

/** Delete a request — ADMIN only. */
export async function deleteApprovalAction(id: string): Promise<SaveResult> {
  const me = await getCurrentUser();
  if (!isAdmin(me))
    return { ok: false, error: "Only an admin can delete requests." };
  await prisma.approvalRequest.deleteMany({ where: { id } });
  revalidatePath("/marketing-os/approvals");
  return { ok: true, items: await listApprovals() };
}
