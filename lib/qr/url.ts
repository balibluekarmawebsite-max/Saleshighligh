/**
 * The public origin used to build QR scan links (/q/<code>).
 *
 * Behind the Apache reverse proxy the Node server's request host is the internal
 * 127.0.0.1:3000, which would make QR codes encode an unreachable address. So we
 * prefer the canonical public URL from env (AUTH_URL is already set for auth in
 * production), then forwarded headers, then the request host as a last resort.
 *
 * Accepts anything with a header getter — Next's headers() result or req.headers.
 */
export function publicOrigin(h: { get(name: string): string | null }): string {
  const env = process.env.AUTH_URL ?? process.env.NEXTAUTH_URL ?? process.env.NEXT_PUBLIC_APP_URL;
  if (env) return env.replace(/\/+$/, "");
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return host ? `${proto}://${host}` : "";
}
