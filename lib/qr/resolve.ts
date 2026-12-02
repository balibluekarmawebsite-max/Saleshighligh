import { prisma } from "@/lib/prisma";
import { parseScan } from "@/lib/qr/scan";

/**
 * Hot-path helpers for the public /q/<code> scan redirect.
 *
 * A printed QR code is scanned over and over, often in bursts (a flyer goes out,
 * dozens of people scan within a minute). The goal here is to keep each scan as
 * close to "read from memory → 302" as possible so those bursts never hammer
 * Postgres, and a momentary DB hiccup can't make the redirect hang — a hung or
 * failed redirect is what surfaces to a visitor as a Cloudflare 520.
 *
 * Nothing here changes the public URL or the redirect behaviour; it only makes
 * the same redirect cheaper and far harder to knock over.
 */

export interface ResolvedQr {
  id: string;
  type: "URL" | "PDF" | "IMAGE";
  /** The redirect target already chosen by type (URL → targetUrl, file → fileUrl). */
  target: string | null;
  isActive: boolean;
}

interface CacheEntry {
  value: ResolvedQr | null; // null = negative cache ("no such code")
  expires: number; // epoch ms
}

// A found code's target rarely changes, so cache it a minute; cache misses and
// paused codes only briefly, so a brand-new or just-activated code shows up fast.
const HIT_TTL_MS = 60_000;
const MISS_TTL_MS = 15_000;
const MAX_ENTRIES = 5_000; // hard cap so the map can never grow without bound

const cache = new Map<string, CacheEntry>();

function putCache(code: string, value: ResolvedQr | null, ttl: number): void {
  // Cheap bound: at the cap, evict the oldest-inserted key (Map preserves order).
  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(code, { value, expires: Date.now() + ttl });
}

/**
 * Resolve a scan code to its redirect target, cached in memory. A cache miss
 * does exactly ONE indexed `findUnique`; the result (including "not found" and
 * "paused") is then cached so repeat scans of the same code skip the DB entirely.
 */
export async function resolveQrTarget(code: string): Promise<ResolvedQr | null> {
  const hit = cache.get(code);
  if (hit && hit.expires > Date.now()) return hit.value;

  const qr = await prisma.qrCode.findUnique({
    where: { code },
    select: { id: true, type: true, targetUrl: true, fileUrl: true, isActive: true },
  });

  if (!qr) {
    putCache(code, null, MISS_TTL_MS);
    return null;
  }

  const resolved: ResolvedQr = {
    id: qr.id,
    type: qr.type,
    target: qr.type === "URL" ? qr.targetUrl : qr.fileUrl,
    isActive: qr.isActive,
  };
  // Active codes get the long TTL; a paused one gets the short TTL so re-enabling
  // it takes effect quickly even without an explicit cache invalidation.
  putCache(code, resolved, resolved.isActive ? HIT_TTL_MS : MISS_TTL_MS);
  return resolved;
}

/**
 * Drop all cached lookups. Called after any QR write (create / pause / activate /
 * delete / re-point) so the change takes effect at once despite the TTL.
 */
export function invalidateQrCache(): void {
  cache.clear();
}

// ---- Bounded, best-effort scan logging -------------------------------------

const MAX_INFLIGHT_LOGS = 100; // a burst can never open more than this many writes
const LOG_TIMEOUT_MS = 4_000; // stop WAITING on a write after this (DB keeps it)
let inflight = 0;

/**
 * Record a scan without ever blocking or breaking the redirect.
 *
 * - If too many writes are already in flight (a burst), the scan is counted-at-
 *   the-door and dropped rather than queued — a missed analytics row is fine; a
 *   redirect that waits on the DB is not.
 * - The wait is capped by a timeout so a slow write can't pin our counter (and,
 *   with the in-flight cap, can't drain the connection pool).
 * - All DB errors are swallowed; logging is strictly best-effort.
 */
export function logScanBestEffort(
  qrCodeId: string,
  headers: { get(name: string): string | null },
): void {
  if (inflight >= MAX_INFLIGHT_LOGS) return;

  let data;
  try {
    data = { qrCodeId, ...parseScan(headers) };
  } catch {
    return; // header parsing should never throw, but never let it break the route
  }

  inflight++;
  let settled = false;
  const release = () => {
    if (settled) return;
    settled = true;
    inflight--;
  };

  const timer = setTimeout(release, LOG_TIMEOUT_MS);
  void prisma.qrScan
    .create({ data })
    .catch(() => {}) // best-effort: a logging failure must be invisible to visitors
    .finally(() => {
      clearTimeout(timer);
      release();
    });
}
