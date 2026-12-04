/**
 * Content Pipeline — DB read layer + date converter. Server-only (Prisma).
 * `publishDate` is a @db.Date, converted to/from "YYYY-MM-DD" at the boundary.
 */

import { prisma } from "@/lib/prisma";
import type { ContentItemRow } from "@/lib/marketing-os/content";

function ymd(d: Date | null): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

export function publishToDate(day: string | null): Date | null {
  return day ? new Date(`${day}T00:00:00.000Z`) : null;
}

export async function listContentItems(): Promise<ContentItemRow[]> {
  const rows = await prisma.contentItem.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    platform: r.platform,
    unit: r.unit,
    owner: r.owner,
    stage: r.stage,
    format: r.format,
    publishDate: ymd(r.publishDate),
    caption: r.caption,
    link: r.link,
  }));
}
