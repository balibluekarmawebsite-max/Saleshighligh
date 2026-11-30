import { type NextRequest, NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";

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

  // targetUrl is stored absolute; hosted files are stored as a site-relative
  // path (/uploads/…) — resolve those against the current origin.
  const destination = /^https?:\/\//i.test(target)
    ? target
    : new URL(target, req.nextUrl.origin).toString();

  return NextResponse.redirect(destination, 302);
}
