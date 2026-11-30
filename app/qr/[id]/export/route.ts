import { type NextRequest, NextResponse } from "next/server";

import { requireQrAccess } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Escape a CSV cell, neutralising spreadsheet formula injection. Device/OS/
 *  browser/referrer come from attacker-influenced request headers, so a value
 *  starting with = + - @ (or a control char) is prefixed with ' so Excel/Sheets
 *  treats it as text, never a formula. */
function csvCell(value: string | null): string {
  if (value == null) return "";
  let s = value;
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const HEADER = [
  "scanned_at_utc",
  "device",
  "os",
  "browser",
  "country",
  "referrer",
  "is_bot",
  "visitor_hash",
];

/** Download every scan for a code as CSV. Gated to QR-access users. */
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const guard = await requireQrAccess();
  if ("response" in guard) return guard.response;

  const qr = await prisma.qrCode.findUnique({ where: { id: params.id }, select: { code: true } });
  if (!qr) return new NextResponse("Not found", { status: 404 });

  const scans = await prisma.qrScan.findMany({
    where: { qrCodeId: params.id },
    orderBy: { scannedAt: "desc" },
    select: {
      scannedAt: true,
      deviceType: true,
      os: true,
      browser: true,
      country: true,
      referrer: true,
      isBot: true,
      ipHash: true,
    },
  });

  const lines = [
    HEADER.join(","),
    ...scans.map((s) =>
      [
        s.scannedAt.toISOString(),
        s.deviceType,
        s.os,
        s.browser,
        s.country,
        s.referrer,
        s.isBot ? "yes" : "no",
        s.ipHash,
      ]
        .map(csvCell)
        .join(","),
    ),
  ];

  return new NextResponse(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="qr-${qr.code}-scans.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
