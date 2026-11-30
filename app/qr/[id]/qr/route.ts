import { type NextRequest, NextResponse } from "next/server";

import { requireQrAccess } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { qrPngBuffer, qrSvg } from "@/lib/qr/image";
import { publicOrigin } from "@/lib/qr/url";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Download a code's QR image as PNG (default) or SVG. Gated to QR-access users. */
export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const guard = await requireQrAccess();
  if ("response" in guard) return guard.response;

  const qr = await prisma.qrCode.findUnique({ where: { id: params.id }, select: { code: true } });
  if (!qr) return new NextResponse("Not found", { status: 404 });

  const scanUrl = `${publicOrigin(req.headers)}/q/${qr.code}`;

  if (req.nextUrl.searchParams.get("format") === "svg") {
    return new NextResponse(await qrSvg(scanUrl), {
      headers: {
        "Content-Type": "image/svg+xml",
        "Content-Disposition": `attachment; filename="qr-${qr.code}.svg"`,
        "Cache-Control": "no-store",
      },
    });
  }

  return new NextResponse(new Uint8Array(await qrPngBuffer(scanUrl)), {
    headers: {
      "Content-Type": "image/png",
      "Content-Disposition": `attachment; filename="qr-${qr.code}.png"`,
      "Cache-Control": "no-store",
    },
  });
}
