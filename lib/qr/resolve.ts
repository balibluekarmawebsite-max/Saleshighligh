import { prisma } from "@/lib/prisma";
import { parseScan } from "@/lib/qr/scan";

/**
 * Hot-path helpers for the public /q/<code> scan redirect.
 *
 * A printed QR code is scanned over and over, often in bursts. The goal is to
 * keep each scan as close to "read from memory → 302" as possible so bursts never
 * hammer Postgres, and — critically — so a slow or down database can NEVER make
 * the redirect hang or fail (a hung/failed redirect is what a visitor sees as a
 * Cloudflare 520). Nothing here changes the public URL or the redirect itself.
 *
 * Design:
 *  - A fresh cache hit never touches the DB.
 *  - A cache miss does ONE indexed lookup, but bounded by a short timeout; if the
 *    DB is slow/down it falls back to the last-known value (even if expired) and
 *    otherwise fails FAST rather than hanging.
 *  - Scan logging is bounded + best-effort and tracks actually-open writes, so it
 *    can't quietly drain the connection pool out from under the lookup.
 *  - A generation counter makes invalidation race-free: an in-flight lookup that
 *    straddles an admin write never writes stale state back into the cache.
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
const LOOKUP_TIMEOUT_MS = 2_500; // stop WAITING on the DB after this — never hang

const cache = new Map<string, CacheEntry>();

// Bumped on every invalidation. A lookup captures it before the DB read and only
// writes the result back if it hasn't changed — so a write that lands mid-lookup
// can't be undone by the lookup repopulating the old value (the invalidate race).
let generation = 0;

/** Evict one entry when at capacity, preferring an already-expired one so a flood
 *  of short-lived negative entries can't push out a legitimately hot code. */
function evictOne(): void {
  let oldest: string | undefined;
  let scanned = 0;
  const now = Date.now();
  for (const [key, entry] of cache) {
    if (oldest === undefined) oldest = key; // Map preserves insertion order
    if (entry.expires <= now) {
      cache.delete(key);
      return;
    }
    if (++scanned >= 64) break; // bounded scan, then fall back to oldest
  }
  if (oldest !== undefined) cache.delete(oldest);
}

function putCache(code: string, value: ResolvedQr | null, ttl: number): void {
  if (cache.size >= MAX_ENTRIES && !cache.has(code)) evictOne();
  cache.set(code, { value, expires: Date.now() + ttl });
}

/** Await a promise but give up after `ms`. The underlying promise is allowed to
 *  settle later (its rejection is swallowed) so a slow query can't crash us. */
async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  void p.catch(() => {}); // if the timeout wins, don't leave an unhandled rejection
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("qr-lookup-timeout")), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Resolve a scan code to its redirect target, cached in memory.
 *
 * Fresh hit → no DB. Miss → one bounded `findUnique`; on a DB timeout/error it
 * serves the last-known value if we have one (stale-while-error), otherwise
 * returns null so the route fails fast (a quick 404 beats a 10s hang → 520).
 */
export async function resolveQrTarget(
  code: string,
): Promise<ResolvedQr | null> {
  const now = Date.now();
  const entry = cache.get(code);
  if (entry && entry.expires > now) return entry.value; // fresh hit, no DB

  const gen = generation;
  let qr: {
    id: string;
    type: "URL" | "PDF" | "IMAGE";
    targetUrl: string | null;
    fileUrl: string | null;
    isActive: boolean;
  } | null;
  try {
    qr = await withTimeout(
      prisma.qrCode.findUnique({
        where: { code },
        select: {
          id: true,
          type: true,
          targetUrl: true,
          fileUrl: true,
          isActive: true,
        },
      }),
      LOOKUP_TIMEOUT_MS,
    );
  } catch {
    // DB slow/down: serve stale if we have it (even expired), else fail fast.
    return entry ? entry.value : null;
  }

  if (!qr) {
    if (gen === generation) putCache(code, null, MISS_TTL_MS);
    return null;
  }

  const resolved: ResolvedQr = {
    id: qr.id,
    type: qr.type,
    target: qr.type === "URL" ? qr.targetUrl : qr.fileUrl,
    isActive: qr.isActive,
  };
  // Only write back if no invalidation happened during the lookup (race-free), and
  // give a paused code the short TTL so re-enabling it reflects quickly.
  if (gen === generation) {
    putCache(code, resolved, resolved.isActive ? HIT_TTL_MS : MISS_TTL_MS);
  }
  return resolved;
}

/**
 * Invalidate cached lookups after a QR write so the change takes effect at once.
 * Pass the affected `code` to drop just that entry (preferred — one admin write no
 * longer cold-flushes every code); omit it to clear everything. Either way the
 * generation bump cancels any lookup that is mid-flight for the same code.
 */
export function invalidateQrCache(code?: string): void {
  generation++;
  if (code) cache.delete(code);
  else cache.clear();
}

// ---- Bounded, best-effort scan logging -------------------------------------

const MAX_INFLIGHT_LOGS = 50; // a burst can never open more than this many writes
let inflight = 0;

/**
 * Record a scan without ever blocking or breaking the redirect.
 *
 * - If too many writes are already OPEN (a burst), the scan is counted-at-the-door
 *   and dropped rather than queued — a missed analytics row is fine; a redirect
 *   that waits on the DB is not.
 * - `inflight` is decremented only when the write actually settles, so it tracks
 *   writes genuinely open against the pool (not a wall-clock window) and the cap
 *   really bounds how much of the connection pool logging can consume.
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
  void prisma.qrScan
    .create({ data })
    .catch(() => {}) // best-effort: a logging failure must be invisible to visitors
    .finally(() => {
      inflight--;
    });
}
