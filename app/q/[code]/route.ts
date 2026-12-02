import { type NextRequest, NextResponse } from "next/server";

import { logScanBestEffort, resolveQrTarget } from "@/lib/qr/resolve";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Public dynamic-QR scan endpoint: /q/<code>.
 *
 * Resolves the active code (memory-cached — see lib/qr/resolve.ts) and
 * 302-redirects to its target (a URL, or a hosted PDF/image under /uploads).
 * Excluded from auth in middleware.ts so printed codes resolve without a login.
 *
 * Kept deliberately light: a cached lookup (no DB on the hot path) plus a bounded,
 * best-effort scan log that never blocks or breaks the redirect. The redirect
 * itself is a bodyless 302, so a scan is as cheap as the origin can serve.
 */
export async function GET(req: NextRequest, { params }: { params: { code: string } }) {
  const code = params.code?.trim();
  if (!code) return new NextResponse("Not found", { status: 404 });

  const qr = await resolveQrTarget(code);
  if (!qr || !qr.isActive || !qr.target) {
    return new NextResponse("This QR code is not available.", { status: 404 });
  }

  // Log the scan WITHOUT blocking the redirect: bounded + best-effort, so a scan
  // burst or a slow DB can never delay or fail the 302 the visitor is waiting on.
  logScanBestEffort(qr.id, req.headers);

  // URL targets are absolute; file targets are site-relative (/uploads/…). A
  // relative Location resolves against the PUBLIC request URL the scanner hit,
  // which is correct behind the reverse proxy — the server's own origin is the
  // internal 127.0.0.1:3000, so building an absolute URL from it would break.
  return new NextResponse(null, {
    status: 302,
    headers: { Location: qr.target, "Cache-Control": "no-store" },
  });
}
