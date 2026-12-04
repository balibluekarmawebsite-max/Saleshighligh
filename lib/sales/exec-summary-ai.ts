/**
 * AI extraction for the Executive Summary (vs Budget) manual-entry form. Takes
 * the user's OWN figures — pasted text or a screenshot of the headline table —
 * and SORTS them into the nine line items × actual/budget/last-year. It invents
 * nothing: a line not present comes back empty. Reuses the shared Groq client.
 */

import {
  groqChat,
  isGroqConfigured,
  parseJsonLoose,
  type GroqImage,
} from "@/lib/weekly/groq";
import {
  coerceExecExtract,
  isExecExtractEmpty,
  type ExecForm,
} from "@/lib/sales/exec-summary";

const SYSTEM = `You read a hotel's monthly "Executive Summary vs Budget" table and return STRICT JSON. The input is the user's own figures (pasted text or a screenshot) — your job is to TRANSCRIBE them, not to compute or invent anything.

Return ONLY this JSON (no prose, no code fences). Use these exact keys, each an object with "actual", "budget" and "lastYear":
{"OCCUPANCY":{"actual":0,"budget":0,"lastYear":0},"ADR":{"actual":0,"budget":0,"lastYear":0},"REVPAR":{"actual":0,"budget":0,"lastYear":0},"ROOM_REVENUE":{"actual":0,"budget":0,"lastYear":0},"FNB":{"actual":0,"budget":0,"lastYear":0},"SPA_WELLNESS":{"actual":0,"budget":0,"lastYear":0},"GALLERY":{"actual":0,"budget":0,"lastYear":0},"OOD":{"actual":0,"budget":0,"lastYear":0},"TOTAL_REVENUE":{"actual":0,"budget":0,"lastYear":0}}

Line items (match on the row label, however it is written):
- OCCUPANCY = Occupancy. Return the PERCENT as shown (e.g. 72.5 for "72.50%"), NOT a 0–1 fraction.
- ADR = Average Daily Rate. REVPAR = RevPAR. ROOM_REVENUE = Room/Rooms Revenue.
- FNB = F&B / Food & Beverage. SPA_WELLNESS = Spa / Wellness. GALLERY = Gallery / Boutique.
- OOD = Other Operating Departments / Others. TOTAL_REVENUE = Total Revenue.

Rules:
- Transcribe the numbers EXACTLY as written; never recompute, round or invent. Keep amounts as plain numbers (you may drop "Rp" and thousands separators, or keep them — both are fine).
- The columns are Actual, Budget and Last Year (sometimes "This Year/Budget/LY"). If a cell or a whole line is missing, OMIT that key or use null — never guess.
- Return ONLY the JSON object. No commentary.`;

export async function extractExecSummary(input: {
  text?: string | null;
  image?: GroqImage | null;
}): Promise<
  { ok: true; data: Partial<ExecForm> } | { ok: false; error: string }
> {
  if (!isGroqConfigured()) {
    return {
      ok: false,
      error:
        "AI extraction is not configured — set GROQ_API_KEY on the server.",
    };
  }
  const text = input.text?.trim();
  if (!text && !input.image) {
    return {
      ok: false,
      error: "Paste the summary table or attach a screenshot first.",
    };
  }
  const user = text
    ? `Transcribe this Executive Summary vs Budget table into the JSON:\n\n${text}`
    : `Transcribe the Executive Summary vs Budget table in the attached image into the JSON.`;
  try {
    const raw = await groqChat({
      system: SYSTEM,
      user,
      image: input.image ?? null,
      jsonMode: !input.image,
      temperature: 0.1,
      maxTokens: 1200,
    });
    const data = coerceExecExtract(parseJsonLoose(raw));
    if (isExecExtractEmpty(data)) {
      return {
        ok: false,
        error:
          "Nothing could be read from that — check the text/image and try again.",
      };
    }
    return { ok: true, data };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "AI extraction failed.",
    };
  }
}
