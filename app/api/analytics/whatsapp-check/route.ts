import type { NextRequest } from "next/server";

import { isWhatsAppConfigured, normalizeE164 } from "@/lib/notify/whatsapp";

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

/** True when the env var exists and is non-empty after trimming — never reveals
 *  the value itself. */
function filled(v: string | undefined): boolean {
  return typeof v === "string" && v.trim().length > 0;
}

/**
 * Read-only WhatsApp diagnostic. Reports what THIS running app process sees for
 * the Twilio WhatsApp config — the same `isWhatsAppConfigured()` the project
 * create/update hook uses. Returns only booleans (set / not set) plus whether
 * the FROM number normalises to valid E.164 — never any secret value.
 *
 *   curl -s -H "Authorization: Bearer <SALES_API_TOKEN|IMPORT_API_TOKEN>" \
 *     http://127.0.0.1:3000/api/analytics/whatsapp-check
 */
export function GET(req: NextRequest): Response {
  const denied = checkToken(req);
  if (denied) return denied;
  const from = process.env.TWILIO_WHATSAPP_FROM;
  return Response.json({
    ok: true,
    marker: "whatsapp-check-v1",
    whatsappConfigured: isWhatsAppConfigured(),
    fromValidE164: filled(from) ? normalizeE164(from) !== null : false,
    fields: {
      TWILIO_ACCOUNT_SID: filled(process.env.TWILIO_ACCOUNT_SID),
      TWILIO_AUTH_TOKEN: filled(process.env.TWILIO_AUTH_TOKEN),
      TWILIO_WHATSAPP_FROM: filled(process.env.TWILIO_WHATSAPP_FROM),
      TWILIO_WHATSAPP_TEMPLATE_SID: filled(
        process.env.TWILIO_WHATSAPP_TEMPLATE_SID,
      ),
      WHATSAPP_DEFAULT_COUNTRY: filled(process.env.WHATSAPP_DEFAULT_COUNTRY),
    },
  });
}
