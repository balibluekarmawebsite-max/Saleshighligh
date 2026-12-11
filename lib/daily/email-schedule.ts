/**
 * Pure send-decision for the automated Daily Report email, so it can't go out
 * stale or twice. The orchestrator (lib/daily/daily-email.ts) gathers the inputs
 * from the DB and clock; this decides. Kept DB/clock-free so it unit-tests
 * cleanly.
 *
 * Rule (in order):
 *   1. force            → send (a manual "send now" / re-send).
 *   2. already sent today → skip (one email per WITA day).
 *   3. data is fresh    → send (yesterday's pull has landed).
 *   4. past the guarantee time → send anyway (stale, but the team always gets a
 *      report by ~10:00; the email's own "as of <date>" header stays honest).
 *   5. otherwise        → skip and wait for a later run.
 */

export interface SendDecisionInput {
  /** WITA minute-of-day now (0–1439). */
  nowMinWita: number;
  /** Newest stored occupancy snapshot date (yyyy-mm-dd), or null if none. */
  latestSnapshotDate: string | null;
  /** Yesterday's WITA date (yyyy-mm-dd) — the day the report should cover. */
  yesterdayWita: string;
  /** Whether a successful send was already logged for today (WITA). */
  alreadySentToday: boolean;
  /** WITA minute-of-day by which the report is sent even if data is still stale. */
  guaranteeMinWita: number;
  /** Bypass every guard (manual send / re-send). */
  force?: boolean;
}

export interface SendDecision {
  send: boolean;
  reason: string;
}

export function dailyEmailSendDecision(i: SendDecisionInput): SendDecision {
  if (i.force) return { send: true, reason: "forced" };
  if (i.alreadySentToday) return { send: false, reason: "already sent today" };
  const fresh =
    i.latestSnapshotDate != null && i.latestSnapshotDate >= i.yesterdayWita;
  if (fresh) return { send: true, reason: "fresh data" };
  if (i.nowMinWita >= i.guaranteeMinWita) {
    return {
      send: true,
      reason: `guarantee time reached; data still stale (latest ${i.latestSnapshotDate ?? "none"})`,
    };
  }
  return {
    send: false,
    reason: `waiting for ${i.yesterdayWita} pull (latest ${i.latestSnapshotDate ?? "none"})`,
  };
}

/** WITA hour the report is sent by even if the morning pull is late (default 10:00). */
export const DAILY_EMAIL_GUARANTEE_HOUR_DEFAULT = 10;

/** Configured guarantee minute-of-day (env override DAILY_REPORT_GUARANTEE_BY_HOUR, 0–23). */
export function dailyEmailGuaranteeMinute(): number {
  const raw = Number(process.env.DAILY_REPORT_GUARANTEE_BY_HOUR);
  const hour =
    Number.isInteger(raw) && raw >= 0 && raw <= 23
      ? raw
      : DAILY_EMAIL_GUARANTEE_HOUR_DEFAULT;
  return hour * 60;
}
