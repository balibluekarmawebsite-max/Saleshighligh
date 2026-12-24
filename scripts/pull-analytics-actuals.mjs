#!/usr/bin/env node
/**
 * Upload monthly PMS actuals (RN sold / occupancy / ADR / revenue) into the
 * Marketing Analytics recap — one POST per (property, year) to
 * POST /api/analytics/actuals. Use it to backfill historical years (2024, 2025)
 * that aren't pulled yet; the current year already falls back to the weekly
 * report's Section B.
 *
 * No dependencies — plain Node (18+, uses global fetch), so it runs on the
 * production server even without dev packages installed.
 *
 * Usage (run from the project root, e.g. /home/bkdash/Saleshighligh):
 *   node scripts/pull-analytics-actuals.mjs <file.csv>
 *   node scripts/pull-analytics-actuals.mjs <file.csv> --url http://localhost:3000
 *   node scripts/pull-analytics-actuals.mjs <file.csv> --dry        # print, don't send
 *
 * CSV columns (header row required, order-independent; delimiter auto-detected
 * as comma, semicolon or tab):
 *   property,year,month,rnSold,occupancy,adr,revenue
 *   - property : BKDS | BKDU | BKV
 *   - occupancy: a fraction (0.7742) OR a percent (77.42) — both accepted
 *   - any numeric cell may be blank; the minimum useful month is rnSold+revenue
 *     (occupancy and ADR are then derived). Thousand separators are tolerated
 *     only with a semicolon/tab delimiter (a comma file must omit them).
 *
 * The bearer token is read from SALES_API_TOKEN or IMPORT_API_TOKEN in the
 * environment, or from the project .env file.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const argv = process.argv.slice(2);
const dry = argv.includes("--dry");
const urlIdx = argv.indexOf("--url");
const baseUrl = (urlIdx >= 0 ? argv[urlIdx + 1] : "https://dashboard.bluekarmasecrets.com").replace(/\/$/, "");
const csvPath = argv.find((a, i) => !a.startsWith("--") && argv[i - 1] !== "--url");

if (!csvPath) {
  console.error("Usage: node scripts/pull-analytics-actuals.mjs <file.csv> [--url <base>] [--dry]");
  process.exit(1);
}

/** Read SALES_API_TOKEN / IMPORT_API_TOKEN from the env or the project .env. */
function loadToken() {
  const fromEnv = (process.env.SALES_API_TOKEN || process.env.IMPORT_API_TOKEN || "").trim();
  if (fromEnv) return fromEnv;
  try {
    const env = readFileSync(resolve(process.cwd(), ".env"), "utf8");
    for (const key of ["SALES_API_TOKEN", "IMPORT_API_TOKEN"]) {
      const m = env.match(new RegExp(`^\\s*${key}\\s*=\\s*(.+?)\\s*$`, "m"));
      if (m) {
        const v = m[1].replace(/^["']|["']$/g, "").trim();
        if (v) return v;
      }
    }
  } catch {
    /* no .env — fall through */
  }
  return "";
}

function detectDelimiter(headerLine) {
  if (headerLine.includes("\t")) return "\t";
  if (headerLine.includes(";")) return ";";
  return ",";
}

function num(v) {
  if (v == null) return null;
  const s = String(v).replace(/[,\s]/g, "").trim();
  if (s === "") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function parseCsv(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() !== "");
  if (lines.length < 2) throw new Error("CSV needs a header row and at least one data row.");
  const delim = detectDelimiter(lines[0]);
  const headers = lines[0].split(delim).map((h) => h.trim().toLowerCase());
  const col = (name) => headers.indexOf(name);
  const need = ["property", "year", "month"];
  for (const n of need) if (col(n) < 0) throw new Error(`CSV is missing the "${n}" column.`);

  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split(delim);
    const get = (name) => {
      const c = col(name);
      return c >= 0 ? (cells[c] ?? "").trim() : "";
    };
    const property = get("property").toUpperCase();
    const year = num(get("year"));
    const month = num(get("month"));
    if (!property || year == null || month == null) continue;
    rows.push({
      property,
      year,
      month,
      rnSold: num(get("rnsold")),
      occupancy: num(get("occupancy")),
      adr: num(get("adr")),
      revenue: num(get("revenue")),
    });
  }
  return rows;
}

async function main() {
  const token = loadToken();
  if (!token && !dry) {
    console.error("No token found. Set SALES_API_TOKEN or IMPORT_API_TOKEN in the environment or .env.");
    process.exit(1);
  }

  const rows = parseCsv(readFileSync(resolve(process.cwd(), csvPath), "utf8"));
  if (rows.length === 0) {
    console.error("No valid data rows found.");
    process.exit(1);
  }

  // Group by property + year → one POST each.
  const groups = new Map();
  for (const r of rows) {
    const key = `${r.property}|${r.year}`;
    const g = groups.get(key) ?? { property: r.property, year: r.year, months: [] };
    g.months.push({ month: r.month, rnSold: r.rnSold, occupancy: r.occupancy, adr: r.adr, revenue: r.revenue });
    groups.set(key, g);
  }

  console.log(`${rows.length} row(s) → ${groups.size} (property, year) push(es) to ${baseUrl}${dry ? "  [DRY RUN]" : ""}\n`);

  let ok = 0;
  for (const g of groups.values()) {
    const body = { property: g.property, year: g.year, source: "manual:pull-analytics-actuals", months: g.months };
    if (dry) {
      console.log(`DRY ${g.property} ${g.year}: ${g.months.length} month(s)`);
      console.log(JSON.stringify(body, null, 2));
      continue;
    }
    try {
      const res = await fetch(`${baseUrl}/api/analytics/actuals`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.ok) {
        ok++;
        console.log(`OK  ${g.property} ${g.year}: ${json.message ?? `${json.written} month(s)`}`);
      } else {
        console.error(`ERR ${g.property} ${g.year}: ${res.status} ${json.error ?? JSON.stringify(json)}`);
      }
    } catch (e) {
      console.error(`ERR ${g.property} ${g.year}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  if (!dry) console.log(`\nDone — ${ok}/${groups.size} push(es) succeeded.`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
