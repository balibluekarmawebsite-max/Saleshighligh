import { randomBytes } from "node:crypto";

// Unambiguous, URL-safe alphabet (no 0/O/1/l/I). 32 characters.
const ALPHABET = "23456789abcdefghijkmnpqrstuvwxyz";

/**
 * A random URL-safe short code for a QR's public /q/<code> link. Uniqueness is
 * enforced by the caller against the DB (plus the QrCode.code unique
 * constraint); 8 characters over a 32-char alphabet ≈ 40 bits of entropy.
 */
export function generateCode(length = 8): string {
  const bytes = randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += ALPHABET.charAt((bytes[i] ?? 0) % ALPHABET.length);
  }
  return out;
}

/**
 * Validate + normalise a user-entered target URL. Only http/https is allowed
 * (blocks javascript:, data:, etc.); a scheme-less value gets https://. Returns
 * the normalised absolute URL, or null when invalid. The redirect is followed by
 * the scanner's own browser (no server-side fetch), so there is no SSRF surface —
 * the point of this check is to keep dangerous schemes out of the stored target.
 */
export function normalizeTargetUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  // Require a dotted hostname so "https://foo" / "localhost" style junk is rejected.
  if (!url.hostname.includes(".")) return null;
  return url.toString();
}
