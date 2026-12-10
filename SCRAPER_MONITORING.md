# Scraper Health monitoring & auto-recovery

How the dashboard watches the VHP scraper / data-push feeds, alerts the team by
email when data doesn't arrive, and (optionally) asks the office-PC scraper to
re-pull the missing day.

See it in the app at **Admin → Scraper Health** (`/admin/scraper`).

---

## 1. What's watched

Every successful push writes an `AuditLog` row (`action` = the feed, `entity` =
the property code). The monitor's "did it arrive today?" signal is simply the
presence of that row for the current Bali (WITA) day.

**Daily feeds** (pushed each morning by the always-on office-PC scraper), per
property (BKDS / BKDU / BKV):

| Feed | Push endpoint | Audit action | Severity |
| ---- | ------------- | ------------ | -------- |
| Occupancy (Yearly Forecast) | `POST /api/daily/pickup` | `daily_pickup_import` | critical |
| Reservation (pickup + arrivals) | `POST /api/daily/reservation` | `daily_reservation_import` | critical |
| Room Departure | `POST /api/daily/departure` | `daily_departure_import` | secondary |
| Cancellations | `POST /api/daily/cancellation` | `daily_cancellation_import` | secondary |

**Weekly feeds** (Friday 06:00 WITA auto-sync): Metricool, Ads/ROAS, and the
queued VHP Section B/C scrape jobs — shown on the page from the last
`weekly_auto_sync` run and the scrape-job queue.

A feed is a **gap** when no successful push landed for today (WITA) **and** we're
past the **recovery start** — `SCRAPER_RECOVERY_DELAY_MIN` (default **15**) minutes
after the morning pull is due (`SCRAPER_PUSH_BY_HOUR`, default **07:00**), i.e.
**07:15 WITA** by default. Before that a not-yet-arrived feed shows as **pending**,
not a gap — so an early or manual check can't mistake "not pulled yet" for
"failed".

**Occupancy also gaps on stale _data_, not only a missing push.** The Occupancy
feed is backed by stored snapshots, so it is additionally flagged **stale** when
its newest stored snapshot has not advanced to **yesterday** (WITA) — even if a
push still arrived today. This catches the silent case where the scraper keeps
POSTing a stale/duplicate file, or a clock-skew overwrite keeps re-stamping the
same date: the push log looks healthy, but the stored data is frozen. A stale
occupancy feed raises the **same gap** as a missing one, so it drives the alert
email and (when `SCRAPER_AUTO_RECOVER` is on) the auto re-pull. The page still
shows the explicit latest-snapshot-date line per property.

---

## 2. The scheduled check

`/api/cron/scraper-check` runs **every ~15 min from 07:00 to 11:45 WITA** (systemd
timer `bk-scraper-check.timer`), starting right after the ~07:00 pulls. A feed
still missing at **07:15** is emailed once and — when `SCRAPER_AUTO_RECOVER` is on
— a re-pull is queued and **re-queued each run** (idempotent per property+feed) until
the feed lands or the **recovery window** ends (`SCRAPER_RECOVERY_WINDOW_MIN`,
default **240** min after the push ≈ **11:00 WITA**), after which the check is
record+email only. A manual **Run check now** ignores the window and re-pulls
immediately. Each run:

1. Computes the health of every daily feed.
2. Emails a gap **once per day** — it de-dups against gaps that were already
   **successfully emailed** today, so a re-check doesn't nag, but a send that
   **failed** (SMTP hiccup) is retried on the next run instead of being lost.
3. When `SCRAPER_AUTO_RECOVER` is on, queues one daily re-pull per property that
   is missing a **critical** feed (see §4).
4. Emails the Daily Report recipients (same SMTP + recipient list as the daily
   email) when there is a newly-detected gap.
5. Records the run (`scraper_check_runs`) for the page's history + the next
   run's de-dup, and writes a `scraper_check` / `scraper_alert` audit row.

Auth is the same `CRON_SECRET` as the other crons. Install:

```bash
sudo bash deploy/install-scraper-check.sh
```

---

## 3. Alert email

Subject: `⚠️ Scraper alert — N feeds missing · BK Daily (YYYY-MM-DD)`. Body: a
table of the missing feeds per property with how long ago each last arrived, and
whether a re-pull was queued. It reuses the Daily Report's SMTP config and
recipient list — manage recipients at **Admin → Email Delivery**.

---

## 4. Auto-recovery — the section "D" job the scraper must handle

Auto-recovery reuses the existing on-demand scrape-job queue
(`/api/jobs/claim` → `/api/jobs/{id}/result`) with a **new section `"D"`** =
"re-run the morning Daily Report pull for one day". The whole morning pull is a
single VHP session that produces all four daily feeds, so **one** section-D job
per property covers every missing daily feed.

A re-pull can target **one feed** (e.g. just "Room Departure") or the **whole
day** (all feeds). The dashboard sets a `feed` on the job; when the dashboard
operator re-pulls a single stale cell, `feed` names that feed, and when they
re-pull a whole property `feed` is `null`.

When the dashboard queues one, the poller's **claim** response gains a job like:

```json
{
  "job": {
    "id": "clx…",
    "property": "BKDU",
    "section": "D",
    "feed": "departure",
    "start": "2026-11-09",
    "end": "2026-11-09",
    "month": "2026-11",
    "week_ending": null
  }
}
```

**Feed → push endpoint** (POST with `Authorization: Bearer <IMPORT_API_TOKEN>`):

| `feed` | VHP report | Push endpoint |
| ------ | ---------- | ------------- |
| `occupancy` | Yearly Forecast Of Room Occupancy | `POST /api/daily/pickup` |
| `reservation` | Reservation by creation date (pickup + arrivals) | `POST /api/daily/reservation` |
| `departure` | Telephone-operator Room Departure | `POST /api/daily/departure` |
| `cancellation` | Cancellation Report | `POST /api/daily/cancellation` |
| `null` | — (re-run all of the above) | all four |

**What the office-PC poller must do for `section === "D"`:**

1. Target snapshot date `start` (= `end`; the day a morning pull reflects —
   yesterday).
2. If `feed` is set, re-run **only that feed's** VHP report and POST it to the
   matching endpoint above (for `occupancy`, **remember to exclude `Compliment`
   and `House Use` sources**, as agreed). If `feed` is `null`, re-run the whole
   daily pull and POST all four.
3. Report the outcome: `POST /api/jobs/{id}/result` with
   `{ "status": "done", "written": <rows>, "message": "re-pull <feed>" }` — or
   `{ "status": "failed", "message": "<reason>" }`.

> ⚠️ **Enable auto-recovery only after the poller understands section `"D"`.**
> Until then, keep `SCRAPER_AUTO_RECOVER` off (the default). The check still
> records and emails gaps; an admin can trigger a re-pull by hand from the
> Scraper Health page when ready. A claimed `"D"` job that an old poller doesn't
> understand would otherwise sit unfinished and be re-queued every 30 minutes.

Enable it by adding to the app's `.env` and restarting:

```bash
SCRAPER_AUTO_RECOVER=1
```

---

## 5. Deploy checklist

```bash
git pull
npm install
npx prisma migrate deploy            # scraper_check_runs + scrape_jobs.feed
npm run build
sudo systemctl restart bk-dashboard
sudo bash deploy/install-scraper-check.sh   # every-15-min recovery timer (first time only)
```

Confirm the route is live: `curl -i http://127.0.0.1:3000/api/cron/scraper-check`
returns a JSON 503 ("CRON_SECRET is not set") on a build that has it, or runs the
check when the bearer secret is sent.
