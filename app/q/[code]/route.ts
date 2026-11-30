import { type NextRequest, NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { parseScan } from "@/lib/qr/scan";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Public dynamic-QR scan endpoint: /q/<code>.
 *
 * Looks up the active code and 302-redirects to its target (a URL, or a hosted
 * PDF/image under /uploads). This route is excluded from auth in middleware.ts
 * so printed codes resolve without a login. Scan logging (device + geo) lands in
 * Phase 3; Phase 1 just makes the redirect work.
 */
export async function GET(req: NextRequest, { params }: { params: { code: string } }) {
  const code = params.code?.trim();
  if (!code) return new NextResponse("Not found", { status: 404 });

  const qr = await prisma.qrCode.findUnique({ where: { code } });
  if (!qr || !qr.isActive) {
    return new NextResponse("This QR code is not available.", { status: 404 });
  }

  const target = qr.type === "URL" ? qr.targetUrl : qr.fileUrl;
  if (!target) {
    return new NextResponse("This QR code has no target configured.", { status: 404 });
  }

  // Log the scan WITHOUT blocking the redirect: parseScan is synchronous, and the
  // insert is fire-and-forget (best-effort — a logging failure never delays or
  // breaks the redirect). On the long-running Node server it completes after the
  // 302 is sent.
  void prisma.qrScan
    .create({ data: { qrCodeId: qr.id, ...parseScan(req.headers) } })
    .catch(() => {});

  // URL targets are absolute; file targets are site-relative (/uploads/…). A
  // relative Location resolves against the PUBLIC request URL the scanner hit,
  // which is correct behind the reverse proxy — the server's own origin is the
  // internal 127.0.0.1:3000, so building an absolute URL from it would break.
  return new NextResponse(null, {
    status: 302,
    headers: { Location: target, "Cache-Control": "no-store" },
  });
}
