/**
 * AI import for the Marketing Calendar. Takes a pasted event list or a
 * screenshot and returns a clean array of event drafts (date / type / title /
 * unit) using the shared Groq client. Transcribe-only: it invents nothing.
 */

import {
  groqChat,
  isGroqConfigured,
  parseJsonLoose,
  type GroqImage,
} from "@/lib/weekly/groq";
import { coerceEventList, type EventDraft } from "@/lib/marketing-os/calendar";

const SYSTEM = `You read a marketing team's list of calendar events and return STRICT JSON — an array, nothing else. The input is the user's own plan (pasted text, a table, or a screenshot). Transcribe it; do not invent events or dates.

Return ONLY a JSON array of objects (no prose, no code fences):
[{"date":"YYYY-MM-DD","endDate":"YYYY-MM-DD","type":"content","title":"…","unit":"…"}]

Fields:
- date: ISO "YYYY-MM-DD" (the START day). If a row shows a day with no year, use the reference year given below. Day-first "5/12" means 5 December.
- endDate: optional ISO END day, ONLY for a multi-day event or a campaign that spans a range (e.g. "20–31 Dec", "5 to 8 December"). Omit it entirely for a single-day event.
- type: one of content | campaign | event | influencer | holiday | deadline. Pick the closest; use "event" if unsure.
- title: the short event name, as written.
- unit: the business unit or property if shown (e.g. "Hotels", "Spa", "Restaurants", "BKDS"), else omit.

Rules:
- One object per event. Keep titles and dates EXACTLY as written; never guess a date you cannot see.
- Drop rows that have no clear date. Return [] if there is nothing usable.`;

export async function extractMarketingEvents(input: {
  text?: string | null;
  image?: GroqImage | null;
  refYear: number;
}): Promise<{ ok: true; events: EventDraft[] } | { ok: false; error: string }> {
  if (!isGroqConfigured()) {
    return {
      ok: false,
      error: "AI import is not configured — set GROQ_API_KEY on the server.",
    };
  }
  const text = input.text?.trim();
  if (!text && !input.image) {
    return {
      ok: false,
      error: "Paste your event list or attach a screenshot first.",
    };
  }
  const user = text
    ? `Reference year: ${input.refYear}.\nExtract the marketing calendar events from this list:\n\n${text}`
    : `Reference year: ${input.refYear}.\nExtract the marketing calendar events from the attached image.`;
  try {
    const raw = await groqChat({
      system: SYSTEM,
      user,
      image: input.image ?? null,
      jsonMode: !input.image,
      temperature: 0.1,
      maxTokens: 2000,
    });
    const events = coerceEventList(parseJsonLoose(raw), input.refYear);
    if (events.length === 0) {
      return {
        ok: false,
        error:
          "No events could be read from that — check the text/image and try again.",
      };
    }
    return { ok: true, events };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "AI import failed.",
    };
  }
}
