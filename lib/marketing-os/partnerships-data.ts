/**
 * Partnerships — DB read layer. Server-only (imports Prisma).
 *
 * Flattens each partnership + its attachments into a `PartnershipRow` the pure
 * `buildPartnershipView` can filter. Assignee USER ids are resolved to display
 * names here; @db.Date columns are emitted as plain "YYYY-MM-DD" strings.
 */

import { prisma } from "@/lib/prisma";
import { listMarketingTeam } from "@/lib/marketing-os/projects-data";
import type {
  PartnershipAttachmentRow,
  PartnershipRow,
} from "@/lib/marketing-os/partnerships";

function ymd(d: Date | null): string | null {
  return d ? d.toISOString().slice(0, 10) : null;
}

function toAttachment(a: {
  id: string;
  isAgreement: boolean;
  kind: "FILE" | "LINK";
  url: string;
  name: string;
  mime: string | null;
  uploadedBy: string | null;
  createdAt: Date;
}): PartnershipAttachmentRow {
  return {
    id: a.id,
    isAgreement: a.isAgreement,
    kind: a.kind,
    url: a.url,
    name: a.name,
    mime: a.mime,
    uploadedBy: a.uploadedBy,
    createdAt: a.createdAt.toISOString().slice(0, 10),
  };
}

type DbPartnership = Awaited<
  ReturnType<typeof prisma.partnership.findMany>
>[number] & {
  attachments: Parameters<typeof toAttachment>[0][];
};

function toRow(p: DbPartnership, nameById: Map<string, string>): PartnershipRow {
  const atts = p.attachments.map(toAttachment);
  return {
    id: p.id,
    partnerName: p.partnerName,
    title: p.title,
    type: p.type,
    status: p.status,
    units: p.units,
    assigneeIds: p.assigneeIds,
    assignees: p.assigneeIds
      .map((id) => nameById.get(id))
      .filter((n): n is string => Boolean(n)),
    contactName: p.contactName,
    contactEmail: p.contactEmail,
    contactPhone: p.contactPhone,
    link: p.link,
    description: p.description,
    validFrom: ymd(p.validFrom),
    validUntil: ymd(p.validUntil),
    createdAt: p.createdAt.toISOString().slice(0, 10),
    agreement: atts.find((a) => a.isAgreement) ?? null,
    files: atts.filter((a) => !a.isAgreement),
  };
}

/** Every partnership + its attachments, soonest-expiry first. */
export async function listPartnerships(): Promise<PartnershipRow[]> {
  const [rows, team] = await Promise.all([
    prisma.partnership.findMany({
      orderBy: [
        { validUntil: { sort: "asc", nulls: "last" } },
        { createdAt: "desc" },
      ],
      include: { attachments: { orderBy: { createdAt: "desc" } } },
    }),
    listMarketingTeam(),
  ]);
  const nameById = new Map(team.map((m) => [m.id, m.name]));
  return (rows as DbPartnership[]).map((p) => toRow(p, nameById));
}
