# VHP Jobs Queue — scraper integration

How the dashboard asks the office‑PC scraper to (re‑)pull data. This is the
contract the scraper (ScraperV2 or the old Python poller) must implement for the
**Re‑pull** buttons, the **auto‑recover** re‑pulls, and the weekly auto‑sync jobs
to actually run.

## Why a queue (pull, not push)

The dashboard **cannot reach the office PC** (it's behind NAT, no public address).
So the dashboard never "sends" a scrape request to the scraper. Instead it writes
a **job** into a queue, and the scraper **polls** the dashboard to claim and run
it. If nothing polls, jobs just sit at `queued` forever — which is exactly what
"Office‑PC poller: No poll since restart" on Admin → Scraper Health means.

## Auth

All three endpoints are token‑gated. Send:

```
Authorization: Bearer <IMPORT_API_TOKEN>
```

(`VHP_JOBS_TOKEN` is also accepted if set; `IMPORT_API_TOKEN` is the default and
the same token the scraper already uses for `/api/import`.)

## The poll loop

Run this forever, every **~1–2 minutes** (the heartbeat the dashboard shows is
simply "when did a claim last happen").

### 1. Claim the next job

```
POST /api/jobs/claim
Authorization: Bearer <token>
Content-Type: application/json

{ "worker": "scraperv2" }
```

Response: `{ "job": { ... } }`, or `{ "job": null }` when the queue is empty.
Calling this **also records the poller heartbeat**, so even an empty poll keeps
the "Office‑PC poller" indicator alive. A claimed job is atomically flipped to
`running`; a job left `running` for **> 30 minutes** is assumed crashed and
auto‑requeued — so always report a result.

### 2. The job object

```json
{
  "id": "clx...",
  "property": "BKDS",
  "section": "D",
  "feed": "occupancy",         // section "D" only; null = pull ALL daily feeds
  "start": "2026-12-07",       // section C/D: date (D: the snapshot day; start==end)
  "end": "2026-12-07",
  "month": "2026-12",          // section B: target month (YYYY-MM)
  "week_ending": "2026-12-10"  // section B/C: the Thursday week-end, when set
}
```

| Section | Meaning | Run & upload to |
| ------- | ------- | --------------- |
| **D** | Daily re‑pull for one snapshot day (`start`). `feed` picks one daily feed, or `null` = all four. | `/api/daily/pickup` (occupancy), `/api/daily/reservation`, `/api/daily/departure`, `/api/daily/cancellation` — send `property` + `snapshotDate=<start>` + the file. |
| **B** | Monthly Yearly‑Forecast for `month`. | `/api/import` with `section=B`, `week_ending`, the CSV. |
| **C** | Reservations for the `start`→`end` range. | `/api/import` with `section=C`, `week_ending`, the CSV. |

The CSV upload is the existing `/api/import` / `/api/daily/*` contract (see
`docs/VHP_INTEGRATION.md`). The job result below is just status bookkeeping for
the UI — the data itself lands through those upload endpoints.

### 3. Report the outcome

```
POST /api/jobs/{id}/result
Authorization: Bearer <token>
Content-Type: application/json

{ "status": "done", "message": "Occupancy re-pulled", "written": 12, "worker": "scraperv2" }
```

`status` is `"done"` or `"failed"`. Idempotent — reporting twice is safe.

## Important: the queue is for RE‑pulls, not the daily report itself

The **normal** daily report is kept current by the scraper's own **morning pull**
that pushes each feed to `/api/daily/*` once a day — that does **not** go through
this queue. The queue only handles on‑demand **Re‑pull** / **auto‑recover** /
weekly‑sync jobs. So a scraper must do **both**: (a) the scheduled morning push,
and (b) this poll loop for re‑pulls. If the morning push stops, the daily report
goes stale even if the poller is running (and vice‑versa).

## Health indicators (Admin → Scraper Health)

- **Office‑PC poller** — green/recent means your poll loop is reaching
  `/api/jobs/claim`. "No poll since restart" = nothing is polling.
- **Daily feeds** — each shows `OK` / `Stale` / `Missing`. The Occupancy feed is
  also `Stale` when the stored snapshot stops advancing, even if a push arrived.
- **Auto re‑pull** — only queues a re‑pull on a missed feed when
  `SCRAPER_AUTO_RECOVER=1` on the server; the poller still has to run it.
- **Recent scrape‑queue jobs** — `queued` that never becomes `done` = the poller
  isn't claiming them.
