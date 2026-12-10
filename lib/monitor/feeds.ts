/**
 * The data feeds the Scraper Health monitor watches.
 *
 * DAILY feeds are pushed each morning by the always-on office-PC VHP scraper
 * (one push per property per feed → one `AuditLog` row with that `action` and the
 * property code as `entity`). The monitor's "did it arrive today?" signal is
 * exactly the presence of that audit row for the current WITA day.
 *
 * Keep the audit `action` strings in step with the import orchestrators
 * (lib/daily/import-*.ts) and the raw-data labels (lib/daily/raw-data.ts).
 */

export type DailyFeedKey = "occupancy" | "reservation" | "departure" | "cancellation";

export interface DailyFeedDef {
  key: DailyFeedKey;
  /** Human label (matches the Raw Data page). */
  label: string;
  /** Audit action logged on a successful push of this feed. */
  auditAction: string;
  /** The push endpoint the scraper POSTs this feed to (for a targeted re-pull). */
  endpoint: string;
  /**
   * Critical feeds drive the alert + auto-recover (the daily report is wrong
   * without them). Secondary feeds are recorded + shown but, on their own, only
   * raise a soft warning.
   */
  critical: boolean;
  /** One-line description for the monitor. */
  note: string;
}

export const DAILY_FEEDS: DailyFeedDef[] = [
  {
    key: "occupancy",
    label: "Occupancy (Yearly Forecast)",
    auditAction: "daily_pickup_import",
    endpoint: "/api/daily/pickup",
    critical: true,
    note: "Rooms on the books per stay month — the core of the daily report.",
  },
  {
    key: "reservation",
    label: "Reservation (pickup + arrivals)",
    auditAction: "daily_reservation_import",
    endpoint: "/api/daily/reservation",
    critical: true,
    note: "Yesterday's pick-up by agent and arrival room counts.",
  },
  {
    key: "departure",
    label: "Room Departure",
    auditAction: "daily_departure_import",
    endpoint: "/api/daily/departure",
    critical: false,
    note: "Departure room counts per stay date.",
  },
  {
    key: "cancellation",
    label: "Cancellations",
    auditAction: "daily_cancellation_import",
    endpoint: "/api/daily/cancellation",
    critical: false,
    note: "Cancelled reservation lines (used to net off same-day cancels).",
  },
];

/** All daily feed keys, for validating a re-pull's feed. */
export const DAILY_FEED_KEYS: DailyFeedKey[] = DAILY_FEEDS.map((f) => f.key);

/** True when `key` is a known daily feed. */
export function isDailyFeedKey(key: string): key is DailyFeedKey {
  return (DAILY_FEED_KEYS as string[]).includes(key);
}

/** Look up a feed definition by key. */
export function feedByKey(key: string): DailyFeedDef | undefined {
  return DAILY_FEEDS.find((f) => f.key === key);
}

/** All daily audit actions, for a single `action in (...)` query. */
export const DAILY_FEED_ACTIONS: string[] = DAILY_FEEDS.map((f) => f.auditAction);

/**
 * Recovery-window timing (all WITA, as minute-of-day). The morning VHP pull is
 * expected to have pushed by ~`SCRAPER_PUSH_BY_HOUR` (default 07:00). A feed that
 * still hasn't arrived `SCRAPER_RECOVERY_DELAY_MIN` (default 15) minutes later is
 * a gap: the team is emailed once and — when the scheduled check runs every ~15
 * min and SCRAPER_AUTO_RECOVER is on — a re-pull is queued, then re-queued each
 * run until the feed lands or we pass the end of the window
 * (`SCRAPER_RECOVERY_WINDOW_MIN`, default 240 = 4h after the push ≈ 11:00). Before
 * the start minute a no-show is "pending", not a gap, so an early/manual check
 * can't mistake "not pulled yet" for "failed".
 */
export const DAILY_PUSH_BY_HOUR_DEFAULT = 7;
export const RECOVERY_DELAY_MIN_DEFAULT = 15;
export const RECOVERY_WINDOW_MIN_DEFAULT = 240;

function intEnv(name: string, def: number, min: number, max: number): number {
  const raw = Number(process.env[name]);
  return Number.isInteger(raw) && raw >= min && raw <= max ? raw : def;
}

/** WITA minute-of-day the morning pull is expected to have pushed by (default 07:00 = 420). */
function pushByMinute(): number {
  return intEnv("SCRAPER_PUSH_BY_HOUR", DAILY_PUSH_BY_HOUR_DEFAULT, 0, 23) * 60;
}

/** First WITA minute-of-day a still-missing feed is a gap (push + delay; default 07:15 = 435). */
export function recoveryStartMinute(): number {
  return pushByMinute() + intEnv("SCRAPER_RECOVERY_DELAY_MIN", RECOVERY_DELAY_MIN_DEFAULT, 1, 180);
}

/** Last WITA minute-of-day auto re-pulls keep firing (push + window; default 11:00 = 660). */
export function recoveryEndMinute(): number {
  return pushByMinute() + intEnv("SCRAPER_RECOVERY_WINDOW_MIN", RECOVERY_WINDOW_MIN_DEFAULT, 15, 1200);
}

/** "HH:MM" label for the recovery start, for the admin page. */
export function recoveryStartLabel(): string {
  const m = recoveryStartMinute();
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** Look up a feed definition by audit action. */
export function feedByAction(action: string): DailyFeedDef | undefined {
  return DAILY_FEEDS.find((f) => f.auditAction === action);
}
