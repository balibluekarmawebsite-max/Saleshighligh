/**
 * WhatsApp notifications for Marketing OS projects — the parallel of the email
 * notifier (lib/marketing-os/project-notify.ts). Sends the approved Twilio
 * template to the assigned team plus (optionally) the project owner when a new
 * project is created. Completely dormant until Twilio is configured (see
 * lib/notify/whatsapp.ts), so it's safe to call on every project create.
 *
 * `prisma` and the audit logger are imported lazily inside the send function so
 * this module stays free of the DB/auth chain — the pure template builder below
 * can be imported and unit-tested on its own.
 */

import { priorityMeta } from "@/lib/marketing-os/projects";
import {
  isWhatsAppConfigured,
  normalizeE164,
  sendWhatsAppTemplate,
} from "@/lib/notify/whatsapp";

function appBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_APP_URL ??
    process.env.APP_URL ??
    process.env.NEXTAUTH_URL ??
    process.env.AUTH_URL ??
    ""
  ).replace(/\/$/, "");
}

/** The fields the template needs — a subset of a MarketingProject row. */
export interface ProjectForWhatsApp {
  name: string;
  owner: string | null;
  priority: Parameters<typeof priorityMeta>[0];
  due: Date | null;
}

/**
 * The Twilio template's variables, keyed by placeholder index:
 *   {{1}} project name · {{2}} owner · {{3}} priority · {{4}} due · {{5}} link
 * Pure + deterministic so it can be unit-tested without a DB.
 */
export function buildProjectWhatsAppVariables(
  p: ProjectForWhatsApp,
  link: string,
): Record<string, string> {
  return {
    "1": p.name,
    "2": p.owner?.trim() || "—",
    "3": priorityMeta(p.priority).label,
    "4": p.due ? p.due.toISOString().slice(0, 10) : "—",
    "5": link || "the Project Database",
  };
}

export interface ProjectWhatsAppResult {
  ok: boolean;
  sent: number;
  skipped: number;
  message: string;
}

/**
 * WhatsApp the assigned team (User ids) and, when includeOwner, the project
 * owner (resolved by name/email like the email notifier), that a new project
 * exists. One template message per person who has a valid WhatsApp number;
 * people without one are skipped. No-ops silently when Twilio isn't configured.
 */
export async function sendNewProjectWhatsApp(
  projectId: string,
  recipientUserIds: string[],
  opts: { includeOwner?: boolean } = {},
): Promise<ProjectWhatsAppResult> {
  if (!isWhatsAppConfigured())
    return { ok: true, sent: 0, skipped: 0, message: "" };

  const { prisma } = await import("@/lib/prisma");

  const p = await prisma.marketingProject.findUnique({
    where: { id: projectId },
  });
  if (!p)
    return { ok: false, sent: 0, skipped: 0, message: "Project not found." };

  // Recipients = the assigned User ids, plus (optionally) the owner matched by
  // name or email — the same resolution the email notifier uses for owners.
  const ids = new Set(recipientUserIds.filter(Boolean));
  const owner = (p.owner ?? "").trim();
  if (opts.includeOwner && owner) {
    const ownerUser = await prisma.user.findFirst({
      where: {
        OR: [
          { name: { equals: owner, mode: "insensitive" } },
          { email: { equals: owner, mode: "insensitive" } },
        ],
      },
      select: { id: true },
    });
    if (ownerUser) ids.add(ownerUser.id);
  }
  if (ids.size === 0) return { ok: true, sent: 0, skipped: 0, message: "" };

  const users = await prisma.user.findMany({
    where: { id: { in: [...ids] } },
    select: { id: true, whatsapp: true },
  });

  const base = appBaseUrl();
  const link = base ? `${base}/marketing-os/projects` : "";
  const variables = buildProjectWhatsAppVariables(p, link);

  let sent = 0;
  let skipped = 0;
  for (const u of users) {
    const to = normalizeE164(u.whatsapp);
    if (!to) {
      skipped++;
      continue;
    }
    const r = await sendWhatsAppTemplate({ to, variables });
    if (r.ok) sent++;
    else skipped++;
  }

  if (sent > 0) {
    const { logAudit } = await import("@/lib/audit");
    await logAudit("mos_project_whatsapp", projectId, { sent, skipped }).catch(
      () => {},
    );
  }

  return {
    ok: sent > 0 || users.length === 0,
    sent,
    skipped,
    message:
      sent > 0
        ? `WhatsApp sent to ${sent}${skipped ? `, ${skipped} skipped (no/invalid number)` : ""}.`
        : "",
  };
}
