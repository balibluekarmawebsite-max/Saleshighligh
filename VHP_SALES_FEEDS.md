# VHP → Sales Highlight auto-pull feeds

Monthly Sales Highlight sections that the VHP scraper can populate directly via
API (instead of the Excel upload). Built one section at a time. Each feed is a
token-gated JSON push that replaces one section's data for a (property, period),
creating the period as DRAFT if needed and refusing a FINAL period.

**Auth (all feeds):** `Authorization: Bearer <SALES_API_TOKEN | IMPORT_API_TOKEN>`.
Set a dedicated `SALES_API_TOKEN` to give these report pulls their own identity,
or reuse the `IMPORT_API_TOKEN` the scraper already has. Routes are excluded from
the login middleware.

---

## 1. Account Production (YTD) — `POST /api/sales/account-production`

**Source:** VHP **Forecast Room Production** report —
`https://e1-vhp.com/fr/report/forecast-room-production`, pulled **year-to-date**:
for a report month of October 2026, pull **1 Jan 2026 → 31 Oct 2026**.

**Dashboard section:** Rooms Analytics → Market & Accounts → *Account Production (YTD)*.

### Request

```
POST https://dashboard.bluekarmasecrets.com/api/sales/account-production
Authorization: Bearer <SALES_API_TOKEN | IMPORT_API_TOKEN>
Content-Type: application/json

{
  "property": "BKDS",
  "period": "2026-10",
  "accounts": [
    { "account": "Booking.com", "type": "OTA",        "roomNights": 1480, "revenue": 2701269602 },
    { "account": "Expedia",     "type": "OTA",        "roomNights": 187,  "revenue": 304408058 },
    { "account": "Hotelbeds",   "type": "Wholesaler", "roomNights": 43,   "revenue": 67872442 },
    { "account": "Luxury Escape","type": "Travel Agent","roomNights": 39, "revenue": 59463443 }
  ],
  "source": "vhp:forecast-room-production"
}
```

| Field | Meaning |
| ----- | ------- |
| `property` | `BKDS` / `BKDU` / `BKV`. |
| `period` | The report month `YYYY-MM`. The data is **YTD through this month** (Jan→this month). |
| `accounts[].account` | Account / booker name as VHP shows it. |
| `accounts[].type` | **Optional.** `OTA` · `Travel Agent` · `Overseas Travel Agent` · `B2B` · `Corporate` · `Direct Booking`. If omitted, the dashboard classifies by name. A **saved segmentation rule** for an account always wins over this (see below), so you don't need to get it perfect. |
| `accounts[].roomNights` | YTD room nights for the account (integer). |
| `accounts[].revenue` | YTD room revenue, IDR (no separators needed; `"1,480"` is also accepted). |
| `source` | Optional label, for logs. |

**Behaviour:** replaces that period's account rows (idempotent — safe to re-send),
sums any duplicate account names, creates the period as DRAFT if new, refuses a
FINAL period (409), and records an ImportHistory + `sales_account_production_import`
audit row (so it shows in Admin → Activity and keeps the summary's "data as of"
current).

**Segmentation (saved, reusable across every property).** Each account is shown
under a segment: **OTA · Travel Agent · Overseas Travel Agent · B2B · Corporate ·
Direct Booking**. A saved rule table (`account_segment_rules`, keyed by account
name) maps specific accounts to a segment — or to `EXCLUDE`, which drops junk rows
(e.g. "T o t a l USD", "redeem voucher") from the report. Rules apply to **every
property and period** and are resolved at read time, so editing a rule re-segments
all existing data without re-scraping. The scraper's `type` and automatic
name-classification are only fallbacks when no rule exists.

### How to pull (the YTD window)
1. Open the VHP Forecast Room Production report for `property`.
2. Set the date range **From = {report-year}-01-01**, **To = last day of the report
   month** (e.g. `2026-01-01` → `2026-10-31`). (VHP requires To ≥ today only for
   *future* pulls; a past/YTD range is fine.)
3. Extract per-account: name, (category if shown), room nights, room revenue.
4. POST the array as above.

### Verify
```
GET https://dashboard.bluekarmasecrets.com/api/sales/account-production?property=BKDS&period=2026-10
Authorization: Bearer <token>
```
Returns the stored rows (newest-first by revenue) and the period status. Then open
**Rooms Analytics → Market & Accounts** for that property/month — the *Account
Production (YTD)* table reflects the push.

---

## 2. Room Types — `POST /api/sales/room-types`

**Source:** VHP **Forecast Room by Room Type** report —
`https://e1-vhp.com/fr/report/forecast-room-by-room-type`, pulled for the
**report month** (e.g. June 2026 → that month's room-type production).

**Dashboard section:** Rooms Analytics → Room Types. **Actuals only** — the
report no longer shows budget, so none is needed.

### Request

```
POST https://dashboard.bluekarmasecrets.com/api/sales/room-types
Authorization: Bearer <SALES_API_TOKEN | IMPORT_API_TOKEN>
Content-Type: application/json

{
  "property": "BKDS",
  "period": "2026-06",
  "roomTypes": [
    { "roomType": "Deluxe Room",   "roomNights": 210, "adr": 1650000, "revenue": 346500000 },
    { "roomType": "Premier Suite", "roomNights": 120, "adr": 2100000, "revenue": 252000000 },
    { "roomType": "Pool Villa",    "roomNights": 90,  "adr": 2600000, "revenue": 234000000 },
    { "roomType": "Family Villa",  "roomNights": 34,  "adr": 2200000, "revenue": 74800000 }
  ],
  "source": "vhp:forecast-room-by-room-type"
}
```

| Field | Meaning |
| ----- | ------- |
| `property` | `BKDS` / `BKDU` / `BKV`. |
| `period` | The report month `YYYY-MM`. |
| `roomTypes[].roomType` | Room type **as VHP shows it** — send the raw code (e.g. `1BPVL`); no need to expand it. Readable names are assigned once in **Admin → Room Type Names** and applied to every period. |
| `roomTypes[].roomNights` | Room nights sold (integer). |
| `roomTypes[].adr` | **Optional** — the dashboard derives revenue ÷ room-nights if omitted. |
| `roomTypes[].revenue` | Room revenue, IDR (separators ok). |

**Behaviour:** replaces that month's room-type rows (idempotent), sums any
duplicate room-type names, derives ADR, creates the period as DRAFT if new,
refuses a FINAL period (409), records ImportHistory + a
`sales_room_type_import` audit row.

### Verify
```
GET https://dashboard.bluekarmasecrets.com/api/sales/room-types?property=BKDS&period=2026-06
Authorization: Bearer <token>
```
Then open **Rooms Analytics → Room Types** — the table, Revenue-by-Room-Type and
Room-Nights-Mix populate from the push.

---

## 3. Guests, Geography & Length of Stay — `POST /api/sales/guests`

**Source:** VHP **Arrival Guest** report —
`https://e1-vhp.com/fr/report/arrival-guest`. Unlike the other feeds this one is
**RAW** — send one row per arrival/reservation and the **server compiles** it
into nationality room-nights and the length-of-stay distribution. No aggregation
on the scraper side.

**Dashboard section:** Rooms Analytics → Guests & Geography (nationality table +
world map, Top-10, and Length of Stay).

### Request

```
POST https://dashboard.bluekarmasecrets.com/api/sales/guests
Authorization: Bearer <SALES_API_TOKEN | IMPORT_API_TOKEN>
Content-Type: application/json

{
  "property": "BKDS",
  "period": "2026-06",
  "scope": "MTD",
  "arrivals": [
    { "country": "Australia", "arrival": "2026-06-01", "departure": "2026-06-05", "rooms": 1, "guests": 2 },
    { "country": "United Kingdom", "arrival": "2026-06-02", "departure": "2026-06-04", "rooms": 1, "guests": 2 },
    { "country": "FR", "nights": 3, "rooms": 1, "guests": 2 }
  ],
  "lastYearArrivals": [
    { "country": "Australia", "nights": 3, "rooms": 1 }
  ],
  "source": "vhp:arrival-guest"
}
```

| Field | Meaning |
| ----- | ------- |
| `property` | `BKDS` / `BKDU` / `BKV`. |
| `period` | Report month `YYYY-MM`. |
| `scope` | `MTD` (the month, default) or `YTD` (Jan→month). See the two-pull note. |
| `arrivals[].country` | Nationality — a country **name** (any spelling: `USA`, `UK`, `South Korea`…) **or** an ISO alpha-2 code (`AU`, `FR`). |
| `arrivals[].arrival` / `.departure` | Stay dates `YYYY-MM-DD` — nights are derived from these… |
| `arrivals[].nights` | …or send nights directly (then dates aren't needed). |
| `arrivals[].rooms` | Rooms on the reservation (default `1`). Room nights = nights × rooms. |
| `arrivals[].guests` | Pax (optional). |
| `lastYearArrivals` | **Optional.** Same window a year earlier, same row shape — fills the **VS LY** column and rank movement. Omit for no comparison. |

**Behaviour:** compiles the raw rows (merging by resolved country, 7+-capped LOS
buckets), then **replaces** that period's nationality rows **for the given
scope**; the LOS distribution is rebuilt from the **MTD** pull. Creates the
period as DRAFT if new, refuses a FINAL period (409), records ImportHistory + a
`sales_guest_arrivals_import` audit row.

### Option B — post the raw CSV (simplest for the scraper)
Instead of building the `arrivals[]` JSON, the scraper can send VHP's exported
**Arrival Guest CSV verbatim** and the server parses it (header detection,
alpha-3 nationality resolution incl. VHP's `INA`=Indonesia, `DD/MM/YY` dates,
`Adult / Child` → guests, cancelled/no-show rows dropped). The `period` and
`property` are read from the report header when not supplied.

```
POST /api/sales/guests
{ "property": "BKDS", "scope": "MTD", "csv": "<the full CSV text>", "source": "vhp:arrival-guest" }
```
Add `"lastYearCsv": "<text>"` for the VS-LY comparison. Everything else (scope,
FINAL lock, idempotent replace) behaves the same as Option A.

**Manual upload:** the same compile is available in the UI at **Admin → Guests
Import** — choose the CSV, preview the detected period/property + the compiled
nationality and LOS tables, then import. Good for a one-off or a back-fill.

### The two pulls (MTD + YTD)
The page has an **MTD / YTD** toggle, so pull twice:
1. **MTD** — arrivals **within the report month** (`scope":"MTD"`). This also
   builds the Length-of-Stay section.
2. **YTD** — arrivals from **Jan 1 → the report month's end** (`"scope":"YTD"`).
   Only needed to populate the YTD toggle; LOS is untouched.

Each pull is independent and idempotent (re-send safely).

### Verify
```
GET https://dashboard.bluekarmasecrets.com/api/sales/guests?property=BKDS&period=2026-06&scope=MTD
Authorization: Bearer <token>
```
Returns the compiled nationality rows (room nights, guests, vs-LY) and the LOS
buckets. Then open **Rooms Analytics → Guests & Geography** for that
property/month.

> **Feed the Marketing Analytics module too.** This same Arrival Guest export
> also powers the raw **Arrival** fact table behind `/analytics` (multi-year,
> cross-property). Post the identical CSV to `/api/analytics/arrivals` as well —
> see **§6**. It's one extra POST of the file you already pulled here.

---

## 4. Digital Ads & ROAS (monthly) — `POST /api/sales/ads/sync`

**Source:** the **ads dashboard API** (not VHP) — the same source the weekly
report uses (`ADS_API_URL` / `ADS_API_KEY`), pulled for the **whole report
month**. There's nothing to scrape or compile; this endpoint triggers the pull
server-side and stores the monthly `AdsPerformance` rows (unit HOTEL, Google +
Meta) the Marketing page reads.

```
POST https://dashboard.bluekarmasecrets.com/api/sales/ads/sync
Authorization: Bearer <SALES_API_TOKEN | IMPORT_API_TOKEN>
Content-Type: application/json

{ "property": "BKDS", "period": "2026-10" }
```

| Field | Meaning |
| ----- | ------- |
| `property` | `BKDS` / `BKDU` / `BKV`. |
| `period` | Report month `YYYY-MM`; the window is the 1st → last day of that month. |

Pulls Google/Meta **spend · impressions · clicks · reach · conversion value**
for the month and upserts `AdsPerformance`. Needs `ADS_API_KEY` on the server
(503 if missing). Creates the period as DRAFT if new, refuses a FINAL period
(409). Editors/admins can also trigger it from the dashboard: **Digital Ads →
"Sync ads from dashboard"**.

## 5. OTA Ranking Tracker — in-app upload (manual + AI)

No scraper endpoint. Enter the monthly Booking.com / Expedia / Tripadvisor
**rank · of-market · rating** in the dashboard: **Digital Ads & Reputation →
OTA Ranking Tracker → "Update ranking"** — type the figures, or paste the text /
attach a screenshot and **Compile with AI**, then Save. Each save is one
recorded month; **"Show all recorded rankings"** lists the full track record and
the **12-Month Rank Trend** plots it. (Rankings are stored in `PlatformRanking`,
keyed by period, so re-saving a month overwrites it.)

---

## 6. Marketing Analytics — raw arrivals — `POST /api/analytics/arrivals`

**Source:** the **same VHP Arrival Guest report as §3** —
`https://e1-vhp.com/fr/report/arrival-guest`. Where §3 _compiles_ a month's
arrivals into nationality + length-of-stay aggregates for the Sales Highlight,
this feed stores the **raw, per-reservation rows** in a persistent `Arrival`
fact table that powers the **Marketing Analytics** module (`/analytics`):
multi-year, cross-property views of channel mix, ADR, room types, nationality &
geography, lead time, seasonality, day-of-week demand and the property
comparison. Nothing is recomputed on the scraper side — the server parses and
derives everything.

**Dashboard section:** the whole **Analytics** area (sidebar → _Analytics_).

### Simplest wiring — post the CSV you already pulled for §3

You already download this report per property for §3. Send the **exact same
CSV** to this endpoint as well — one extra POST of the identical body:

```
POST https://dashboard.bluekarmasecrets.com/api/analytics/arrivals
Authorization: Bearer <SALES_API_TOKEN | IMPORT_API_TOKEN>
Content-Type: application/json

{ "property": "BKDS", "csv": "<the full Arrival Guest CSV text>", "source": "vhp:arrival-guest" }
```

- `property` is **required** with `csv` (`BKDS` / `BKDU` / `BKV`) — a
  single-property CSV export has no property marker inside it.
- **Send the raw export, not a reduced row set.** The analytics views need the
  per-reservation columns the report already has — **reservation number, arrival
  & departure, nights, room rate, room type, nationality, booking agent, created
  date, status**. (The §3 `arrivals[]` shape only carries country + nights +
  rooms, which is not enough here.) Posting the CSV keeps every column.
- **Dates:** VHP's day-first dates (`DD/MM/YY` or `DD/MM/YYYY`, as in §3) are
  handled server-side — the column's locale is auto-detected from its own rows,
  so **don't pre-convert** dates or numbers; send them verbatim.
- **Idempotent:** rows are de-duplicated on `(property, reservation number)` and
  insert-only, so re-posting a month — or an overlapping date range — adds only
  genuinely new reservations and never double-counts. Overlap freely.

### Alternatives

- **Structured rows (JSON)** — if you'd rather send parsed rows than the CSV,
  post `{ "property": "BKDS", "source": "vhp:arrival-guest", "arrivals": [ … ] }`
  where each row carries as many of these as you have:
  `reservationNumber`, `arrival`, `departure`, `nights`, `rate`, `roomType`,
  `nationality`, `agent`, `created` (booking date), `status`, `guests`.
- **Raw `.xlsx` workbook (base64)** — for a one-shot historical back-fill, a
  multi-sheet workbook (one sheet per property-month, old `BKS`/`BKU` codes and
  2-digit years tolerated) can be posted whole:
  `{ "workbookBase64": "<xlsx base64>", "fallbackProperty": "BKDU", "source": "backfill" }`.
  (`fallbackProperty` is only used for sheets whose name has no property token.)

### Cadence

- **One-time back-fill:** post as much history as VHP will export (a wide date
  range per property, or the multi-sheet workbook). This fills the multi-year
  charts.
- **Ongoing:** alongside each §3 pull, post the **YTD** Arrival Guest export
  (1 Jan → today) for each property. Because the feed is idempotent, re-posting
  the whole year each time simply tops up the new reservations.

### Verify

```
curl -H "Authorization: Bearer <token>" \
  "https://dashboard.bluekarmasecrets.com/api/analytics/arrivals"
```

Returns `{ ok, total, byProperty:[{property,count}], span:{min,max} }`. Each push
is also recorded in **Admin → Activity** as `analytics_arrivals_import`, and the
`/analytics` pages populate once rows land.

> **Note — status rows.** Unlike §3 (which drops cancelled / no-show rows), this
> raw feed stores **every** row and keeps its `status`, so the fact table stays a
> faithful copy of the export. Treat the analytics figures as _booked/arrived
> reservations as VHP recorded them_; dedicated cancellation handling is a later
> enhancement.

---

## 7. Marketing Analytics — monthly PMS actuals (recap) — `POST /api/analytics/actuals`

**Why:** the Marketing Analytics **recap** — the headline **Occupancy · ADR ·
RevPAR · Revenue · RN sold** on the Overview page and the Compare-properties
matrix — now reads **precise PMS monthly actuals** so it matches the weekly
report, instead of being computed from the raw arrival list. (The arrival list
under-counts room-nights and carries a higher average rate, so the two never
agreed.) Everything else on `/analytics` — channel mix, nationality & geography,
length of stay, booking window, room types, day-of-week — still comes from the
raw arrivals of **§6**.

This is a **dedicated** store (`MonthlyActual`), **separate** from the weekly
report's Section B, so you can pull **any year (2024, 2025, 2026 …)**
independently without touching the weekly module.

**Dashboard section:** Analytics → Overview (KPI cards + Monthly performance) and
Analytics → Compare properties.

### Request

```
POST https://dashboard.bluekarmasecrets.com/api/analytics/actuals
Authorization: Bearer <SALES_API_TOKEN | IMPORT_API_TOKEN>
Content-Type: application/json

{
  "property": "BKDS",
  "year": 2025,
  "source": "vhp:yearly-forecast",
  "months": [
    { "month": 1, "rnSold": 432, "occupancy": 0.7742, "adr": 1676853, "revenue": 724400686 },
    { "month": 2, "rnSold": 388, "occupancy": 0.73,   "adr": 1710000, "revenue": 663480000 }
  ]
}
```

| Field | Meaning |
| ----- | ------- |
| `property` | `BKDS` / `BKDU` / `BKV`. |
| `year` | The calendar year these months belong to (2000–2100). |
| `months[].month` | Month number `1`–`12`. |
| `months[].rnSold` | Room-nights sold that month (integer). The source of truth for occupancy: occupancy = `rnSold ÷ (rooms × days-in-month)`. |
| `months[].occupancy` | **Optional.** A `0–1` fraction (`0.7742`) **or** a percent (`77.42`) — both accepted. If omitted it's derived from `rnSold`. |
| `months[].adr` | **Optional.** Average room rate, IDR. Derived from `revenue ÷ rnSold` if omitted. |
| `months[].revenue` | Room revenue that month, IDR (separators like `"724,400,686"` are accepted). |
| `months[].revpar` | **Optional** — derived (`revenue ÷ available room-nights`) if omitted. |
| `source` | Optional label, for the audit log. |

These are exactly the Section B figures (RN SOLD · OCCUPANCY · ARR · REVENUE)
from the weekly report's *YTD Actual & Forecast* table, one row per month.

**Behaviour:** **merge-upsert** on (property, year, month) — only the months you
send are written, so a partial-year push never wipes other months; re-sending a
month overwrites it. Records an `analytics_actuals_import` audit row (Admin →
Activity).

### Fallback (so nothing is ever blank)

For a given (property, year) the recap reads, in order: **(1)** these dedicated
monthly actuals; **(2)** if that year hasn't been pulled here yet, the weekly
report's Section B actuals for the year; **(3)** if neither exists (or for a
custom day range, which monthly data can't slice), the raw arrival-list
computation — the Overview/Compare caption then reads *"from arrival list"*
instead of *"from PMS actuals"*. So 2026 works immediately from Section B, and
2024/2025 become precise as soon as you pull them here.

### How to pull
1. Open VHP's yearly forecast / room-production report for `property` and the
   target `year` (the same figures the weekly report Section B uses).
2. Read each month's **RN sold, occupancy, ARR, revenue**.
3. POST the `months[]` array. Pull once per (property, year); re-send to refresh.

### Verify
```
curl -H "Authorization: Bearer <token>" \
  "https://dashboard.bluekarmasecrets.com/api/analytics/actuals"
```
Returns `{ ok, total, byPropertyYear:[{property,year,months}] }`. Then open
**Analytics → Overview** for that property/month — the KPI cards and caption flip
to *"headline from PMS actuals"* and match the weekly report.

---

_More sections (Booking Pace & Forecast) will follow the same pattern as they're
wired up._
