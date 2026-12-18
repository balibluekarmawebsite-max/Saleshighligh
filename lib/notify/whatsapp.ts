/**
 * WhatsApp sender via the Twilio WhatsApp API (the official WhatsApp Business
 * Platform behind Twilio). Configured entirely from env, so the feature stays
 * completely dormant until the credentials + an approved template are set —
 * the same "off until configured" pattern as the SMTP mailer.
 *
 *   TWILIO_ACCOUNT_SID          Twilio account SID (starts "AC…")
 *   TWILIO_AUTH_TOKEN           Twilio auth token
 *   TWILIO_WHATSAPP_FROM        the dedicated sender number, E.164 (+62…)
 *   TWILIO_WHATSAPP_TEMPLATE_SID the approved Content template SID ("HX…")
 *   WHATSAPP_DEFAULT_COUNTRY    (optional) country code for local 0-numbers,
 *                               digits only, default "62" (Indonesia)
 *
 * The message is always sent as an approved template (ContentSid +
 * ContentVariables) because these are business-initiated notifications sent
 * outside any 24-hour customer window — WhatsApp requires a template there.
 */

const TWILIO_MESSAGES_URL = (accountSid: string) =>
  `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`;

/** E.164 shape: a leading +, a non-zero country digit, then 6–14 more digits. */
const E164_RE = /^\+[1-9]\d{6,14}$/;

/**
 * Normalize a human-typed phone number to E.164 (e.g. "+6281234567890"), or
 * null if it can't be made valid. Handles a leading "+", a "00" international
 * prefix, and a local trunk "0" (mapped to the default country code). Bare
 * digits are assumed to already include the country code.
 */
export function normalizeE164(
  raw: string | null | undefined,
  defaultCountry: string = (process.env.WHATSAPP_DEFAULT_COUNTRY || "62").replace(
    /\D/g,
    "",
  ) || "62",
): string | null {
  if (!raw) return null;
  const hadPlus = raw.trim().startsWith("+");
  const digits = raw.replace(/\D/g, "");
  if (!digits) return null;

  let e164: string;
  if (hadPlus) {
    e164 = `+${digits}`;
  } else if (digits.startsWith("00")) {
    // International call prefix (e.g. 0062… → +62…).
    e164 = `+${digits.slice(2)}`;
  } else if (digits.startsWith("0")) {
    // Local trunk 0 (e.g. 0812… → +62 812…).
    e164 = `+${defaultCountry}${digits.slice(1)}`;
  } else {
    // Already has a country code, with or without a leading +.
    e164 = `+${digits}`;
  }
  return E164_RE.test(e164) ? e164 : null;
}

interface WhatsAppConfig {
  accountSid: string;
  authToken: string;
  from: string;
  templateSid: string;
}

/** Resolve the Twilio config from env, or null if anything required is missing. */
function whatsAppConfig(): WhatsAppConfig | null {
  const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const fromRaw = process.env.TWILIO_WHATSAPP_FROM?.trim();
  const templateSid = process.env.TWILIO_WHATSAPP_TEMPLATE_SID?.trim();
  if (!accountSid || !authToken || !fromRaw || !templateSid) return null;
  const from = normalizeE164(fromRaw);
  if (!from) return null;
  return { accountSid, authToken, from, templateSid };
}

/** True when Twilio WhatsApp is fully configured (so sending is live). */
export function isWhatsAppConfigured(): boolean {
  return whatsAppConfig() !== null;
}

export interface WhatsAppSendResult {
  ok: boolean;
  sid?: string;
  error?: string;
}

/**
 * Send one approved-template WhatsApp message. `variables` maps the template's
 * placeholders by index, e.g. { "1": "Launch deck", "2": "Billy" }. Resolves
 * with ok:false (never throws) so callers can keep going on a single failure.
 */
export async function sendWhatsAppTemplate(input: {
  to: string;
  variables: Record<string, string>;
}): Promise<WhatsAppSendResult> {
  const cfg = whatsAppConfig();
  if (!cfg) return { ok: false, error: "WhatsApp is not configured." };
  const to = normalizeE164(input.to);
  if (!to) return { ok: false, error: `Invalid WhatsApp number: ${input.to}` };

  const body = new URLSearchParams({
    From: `whatsapp:${cfg.from}`,
    To: `whatsapp:${to}`,
    ContentSid: cfg.templateSid,
    ContentVariables: JSON.stringify(input.variables),
  });
  const auth = Buffer.from(`${cfg.accountSid}:${cfg.authToken}`).toString(
    "base64",
  );

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(TWILIO_MESSAGES_URL(cfg.accountSid), {
      method: "POST",
      headers: {
        Authorization: `Basic ${auth}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body,
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as {
      sid?: string;
      message?: string;
    };
    if (!res.ok) {
      return {
        ok: false,
        error: data.message
          ? `Twilio ${res.status}: ${data.message}`
          : `Twilio error ${res.status}`,
      };
    }
    return { ok: true, sid: data.sid };
  } catch (e) {
    return {
      ok: false,
      error:
        e instanceof Error
          ? e.name === "AbortError"
            ? "WhatsApp send timed out."
            : e.message
          : "WhatsApp send failed.",
    };
  } finally {
    clearTimeout(timer);
  }
}
