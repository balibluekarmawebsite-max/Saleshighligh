import type { NextRequest } from "next/server";

import { fromAddress, isSmtpConfigured } from "@/lib/daily/mailer";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Shared-secret bearer check: SALES_API_TOKEN or the existing IMPORT_API_TOKEN. */
function checkToken(req: NextRequest): Response | null {
  const sales = (process.env.SALES_API_TOKEN ?? "").trim();
  const importTok = (process.env.IMPORT_API_TOKEN ?? "").trim();
  if (!sales && !importTok) {
    return Response.json(
      {
        ok: false,
        error:
          "No token configured — set SALES_API_TOKEN or IMPORT_API_TOKEN on the server.",
      },
      { status: 503 },
    );
  }
  const header = req.headers.get("authorization") ?? "";
  const sent = (header.match(/^Bearer\s+(.*)$/i)?.[1] ?? "").trim();
  if ((sales && sent === sales) || (importTok && sent === importTok)) return null;
  return Response.json({ ok: false, error: "invalid token" }, { status: 401 });
}

/** True when the env var exists and is non-empty after trimming — i.e. what
 *  isSmtpConfigured() effectively requires. Never reveals the value itself. */
function filled(v: string | undefined): boolean {
  return typeof v === "string" && v.trim().length > 0;
}

/**
 * Read-only mail diagnostic. Reports what THIS running app process actually sees
 * for SMTP — the same `isSmtpConfigured()` used by the daily report, new-project
 * email, and the project conversation email. Returns only booleans (set /
 * not set), never any secret value, so it is safe to curl and paste.
 *
 *   curl -s -H "Authorization: Bearer <SALES_API_TOKEN|IMPORT_API_TOKEN>" \
 *     https://dashboard.bluekarmasecrets.com/api/analytics/mail-check
 */
export function GET(req: NextRequest): Response {
  const denied = checkToken(req);
  if (denied) return denied;
  return Response.json({
    ok: true,
    marker: "mail-check-v1",
    smtpConfigured: isSmtpConfigured(),
    fromAddressResolved: filled(fromAddress()),
    fields: {
      SMTP_HOST: filled(process.env.SMTP_HOST),
      SMTP_PORT: filled(process.env.SMTP_PORT),
      SMTP_SECURE: filled(process.env.SMTP_SECURE),
      SMTP_USER: filled(process.env.SMTP_USER),
      SMTP_PASS: filled(process.env.SMTP_PASS),
      DAILY_REPORT_FROM: filled(process.env.DAILY_REPORT_FROM),
      DAILY_REPORT_TO: filled(process.env.DAILY_REPORT_TO),
    },
  });
}
