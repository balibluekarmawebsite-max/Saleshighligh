/**
 * Approval Center — DB read layer + date converter. Server-only (Prisma).
 */

import { prisma } from "@/lib/prisma";
import type { ApprovalRow } from "@/lib/marketing-os/approvals";

function ymd(d: Date | null): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

export function dueToDate(day: string | null): Date | null {
  return day ? new Date(`${day}T00:00:00.000Z`) : null;
}

export async function listApprovals(): Promise<ApprovalRow[]> {
  const rows = await prisma.approvalRequest.findMany({
    orderBy: { createdAt: "desc" },
  });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    type: r.type,
    submittedBy: r.submittedBy,
    unit: r.unit,
    note: r.note,
    amount: r.amount === null ? null : Number(r.amount),
    link: r.link,
    dueDate: ymd(r.dueDate),
    status: r.status,
    decidedBy: r.decidedBy,
    decidedAt: r.decidedAt ? r.decidedAt.toISOString() : null,
    decisionNote: r.decisionNote,
    createdAt: r.createdAt.toISOString(),
  }));
}
