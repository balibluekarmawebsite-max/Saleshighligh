/**
 * Orchestrates the automated Daily Report email: gather the data, render it,
 * send it via SMTP, and record an audit row. Safe no-op (sent:false) when email
 * isn't configured, so the scheduler can run harmlessly until credentials land.
 */

import { logAudit } from "@/lib/audit";
import { buildDailyDetailData } from "@/lib/daily/daily-detail-data";
import { renderDailyDetailEmail } from "@/lib/daily/daily-detail-render";
import { buildAllWorkbooks } from "@/lib/daily/daily-xlsx";
import { witaDateIso, witaMinuteOfDay } from "@/lib/daily/date";
import {
  dailyEmailGuaranteeMinute,
  dailyEmailSendDecision,
} from "@/lib/daily/email-schedule";
import {
  isSmtpConfigured,
  sendMail,
  type MailAttachment,
} from "@/lib/daily/mailer";
import { getDailyRecipientEmails } from "@/lib/daily/recipients";
import { prisma } from "@/lib/prisma";

export interface DailyReportResult {
  sent: boolean;
  reason?: string;
  to?: string[];
  properties?: number;
  subject?: string;
}

/** Deep-link to the live Daily Report, from APP_URL / auth URL env. */
function dashboardLink(): string | undefined {
  const base = (
    process.env.APP_URL ||
    process.env.NEXTAUTH_URL ||
    process.env.AUTH_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "");
  return base ? `${base}/daily` : undefined;
}

/** Newest stored occupancy snapshot date across all properties (yyyy-mm-dd), or null. */
async function latestSnapshotDateGlobal(): Promise<string | null> {
  const r = await prisma.dailyPickupSnapshot.aggregate({
    _max: { snapshotDate: true },
  });
  return r._max.snapshotDate
    ? r._max.snapshotDate.toISOString().slice(0, 10)
    : null;
}

/** Whether a successful Daily Report email was already logged for today (WITA). */
async function sentDailyReportToday(nowMs: number): Promise<boolean> {
  const rows = await prisma.auditLog.findMany({
    where: { action: "daily_report_email" },
    orderBy: { createdAt: "desc" },
    take: 10,
    select: { createdAt: true, detail: true },
  });
  const todayWita = witaDateIso(nowMs, 0);
  for (const r of rows) {
    const d =
      r.detail && typeof r.detail === "object" && !Array.isArray(r.detail)
        ? (r.detail as Record<string, unknown>)
        : {};
    // Rows written before the status field existed were success-only logs.
    const status = typeof d.status === "string" ? d.status : "sent";
    if (status === "sent")
      return witaDateIso(r.createdAt.getTime(), 0) === todayWita;
  }
  return false;
}

export async function sendDailyReport(
  opts: { force?: boolean; nowMs?: number } = {},
): Promise<DailyReportResult> {
  const startedMs = Date.now();
  const nowMs = opts.nowMs ?? startedMs;

  const to = await getDailyRecipientEmails();
  if (!isSmtpConfigured() || to.length === 0) {
    const reason = !isSmtpConfigured()
      ? "SMTP not configured — set SMTP_* in .env"
      : "no recipients — add one in Email Delivery (or set DAILY_REPORT_TO)";
    // Record the skip too, so the monitor shows the job ran but email is off.
    await logAudit("daily_report_email", "(skipped)", {
      status: "skipped",
      reason,
    }).catch(() => {});
    return { sent: false, reason };
  }

  // Don't send stale or duplicate. The report should cover YESTERDAY (WITA); if
  // the morning pull hasn't landed yet, wait for a later run rather than mail a
  // day-old report. Send at most once per day. A guarantee time (~10:00) still
  // sends even if the pull is late, so the team always gets a report. `force`
  // (manual send / re-send) bypasses both guards.
  const decision = dailyEmailSendDecision({
    nowMinWita: witaMinuteOfDay(nowMs),
    latestSnapshotDate: await latestSnapshotDateGlobal(),
    yesterdayWita: witaDateIso(nowMs, -1),
    alreadySentToday: await sentDailyReportToday(nowMs),
    guaranteeMinWita: dailyEmailGuaranteeMinute(),
    force: opts.force,
  });
  if (!decision.send) {
    await logAudit("daily_report_email", "(skipped)", {
      status: "skipped",
      reason: decision.reason,
    }).catch(() => {});
    return { sent: false, reason: decision.reason };
  }

  try {
    const data = await buildDailyDetailData();
    const { subject, html, text } = renderDailyDetailEmail(data, {
      dashboardUrl: dashboardLink(),
    });

    // One Excel workbook per property (daily grid + month-tab history), attached.
    // Best-effort: a workbook-generation hiccup must never block the text email,
    // which is the primary deliverable.
    let attachments: MailAttachment[] = [];
    try {
      const workbooks = await buildAllWorkbooks();
      attachments = workbooks.map((w) => ({
        filename: w.filename,
        content: w.buffer,
      }));
    } catch {
      attachments = [];
    }

    const { messageId } = await sendMail({
      to,
      subject,
      html,
      text,
      attachments,
    });
    await logAudit("daily_report_email", subject, {
      status: "sent",
      to,
      properties: data.properties.length,
      attachments: attachments.length,
      messageId,
      durationMs: Date.now() - startedMs,
    }).catch(() => {});
    return { sent: true, to, properties: data.properties.length, subject };
  } catch (e) {
    // Record the failure for the monitor, then re-throw so the cron route still
    // surfaces a 500 (its non-200 is what any external alerting keys on).
    const error = e instanceof Error ? e.message : "daily report email failed";
    await logAudit("daily_report_email", "(failed)", {
      status: "failed",
      error,
      to,
      durationMs: Date.now() - startedMs,
    }).catch(() => {});
    throw e;
  }
}
