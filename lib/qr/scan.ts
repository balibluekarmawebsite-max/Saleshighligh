import { createHash } from "node:crypto";

import ip3country from "ip3country";
import UAParser from "ua-parser-js";

export interface ScanInfo {
  ipHash: string | null;
  country: string | null;
  city: string | null;
  deviceType: string | null;
  os: string | null;
  browser: string | null;
  referrer: string | null;
  isBot: boolean;
}

type HeaderBag = { get(name: string): string | null };

// Link-preview crawlers / automated clients that shouldn't count as real scans.
const BOT_RE =
  /bot|crawl|spider|slurp|facebookexternalhit|facebookcatalog|whatsapp|telegram|twitterbot|slackbot|discordbot|linkedinbot|embedly|pinterest|bitlybot|skypeuripreview|redditbot|applebot|bingpreview|google-?(inspectiontool|other)|headless|phantomjs|puppeteer|monitor|uptime|pingdom|curl|wget|python-requests|axios|go-http-client|okhttp|java\//i;

let ipDbReady = false;
function countryFromIp(ip: string | null): string | null {
  // ip3country is IPv4-only; skip anything that isn't a dotted quad.
  if (!ip || !/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return null;
  try {
    if (!ipDbReady) {
      ip3country.init();
      ipDbReady = true;
    }
    return ip3country.lookupStr(ip);
  } catch {
    return null;
  }
}

/** The client IP from proxy headers (CF, real-ip, or the first X-Forwarded-For hop). */
export function clientIp(h: HeaderBag): string | null {
  const cf = h.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const real = h.get("x-real-ip");
  if (real) return real.trim();
  const xff = h.get("x-forwarded-for");
  if (xff) {
    const first = (xff.split(",")[0] ?? "").trim();
    return first || null;
  }
  return null;
}

/** Salted, truncated SHA-256 of the IP — enough to count uniques, never the raw IP. */
export function hashIp(ip: string | null): string | null {
  if (!ip) return null;
  const salt = process.env.AUTH_SECRET ?? process.env.QR_IP_SALT ?? "bk-qr-salt";
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}

function referrerHost(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const host = new URL(raw).hostname.replace(/^www\./, "");
    return host || null;
  } catch {
    return raw.slice(0, 100) || null;
  }
}

/**
 * Build a QrScan record from request headers. Pure + synchronous, so it is safe
 * to call inline just before the redirect without adding latency.
 */
export function parseScan(h: HeaderBag): ScanInfo {
  const ua = (h.get("user-agent") ?? "").trim();
  const ip = clientIp(h);
  const parsed = new UAParser(ua).getResult();

  // Country: prefer a proxy-provided header (free + accurate), else IP lookup.
  const headerCountry = h.get("cf-ipcountry") ?? h.get("x-vercel-ip-country");
  const country =
    headerCountry && headerCountry !== "XX" ? headerCountry : countryFromIp(ip);

  return {
    ipHash: hashIp(ip),
    country: country ? country.toUpperCase().slice(0, 2) : null,
    city: null, // city needs a heavier DB; country-level only for now
    deviceType: parsed.device.type ?? "desktop", // ua-parser leaves desktop undefined
    os: parsed.os.name ?? null,
    browser: parsed.browser.name ?? null,
    referrer: referrerHost(h.get("referer") ?? h.get("referrer")),
    isBot: ua === "" || BOT_RE.test(ua),
  };
}
