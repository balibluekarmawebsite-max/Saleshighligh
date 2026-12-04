/**
 * Project Database — DB read layer + date converters. Server-only (Prisma).
 * `due` is a @db.Date; converted to/from "YYYY-MM-DD" at the boundary.
 */

import { prisma } from "@/lib/prisma";
import type { MarketingProjectRow } from "@/lib/marketing-os/projects";

export function dueToDate(ymd: string | null): Date | null {
  return ymd ? new Date(`${ymd}T00:00:00.000Z`) : null;
}

function toRow(p: {
  id: string;
  name: string;
  unit: string | null;
  owner: string | null;
  priority: MarketingProjectRow["priority"];
  stage: string;
  status: MarketingProjectRow["status"];
  progress: number;
  due: Date | null;
  notes: string | null;
}): MarketingProjectRow {
  return {
    id: p.id,
    name: p.name,
    unit: p.unit,
    owner: p.owner,
    priority: p.priority,
    stage: p.stage,
    status: p.status,
    progress: p.progress,
    due: p.due ? p.due.toISOString().slice(0, 10) : null,
    notes: p.notes,
  };
}

/** All projects, due soonest first (undated last), then by creation order. */
export async function listProjects(): Promise<MarketingProjectRow[]> {
  const rows = await prisma.marketingProject.findMany({
    orderBy: [{ due: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
  });
  return rows.map(toRow);
}
