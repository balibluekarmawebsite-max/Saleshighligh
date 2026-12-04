/**
 * AI import for the Content Pipeline. Takes a pasted content plan or a
 * screenshot and returns clean content drafts using the shared Groq client.
 * Transcribe-only: it invents nothing.
 */

import {
  groqChat,
  isGroqConfigured,
  parseJsonLoose,
  type GroqImage,
} from "@/lib/weekly/groq";
import {
  coerceContentList,
  CONTENT_PLATFORMS,
  CONTENT_STAGES,
  type ContentDraft,
} from "@/lib/marketing-os/content";

const PLATFORMS = CONTENT_PLATFORMS.map((p) => p.key).join(", ");
const STAGES = CONTENT_STAGES.map((s) => `${s.label} → ${s.key}`).join(", ");

const SYSTEM = `You read a marketing team's content plan and return STRICT JSON — an array, nothing else. The input is the user's own plan (pasted text, a table, or a screenshot). Transcribe it; do not invent posts.

Return ONLY a JSON array of objects (no prose, no code fences):
[{"title":"…","platform":"Instagram","unit":"Hotels","owner":"Agnes","stage":"IDEA","format":"Reel","publishDate":"YYYY-MM-DD","caption":"…","link":"…"}]

Fields:
- title: the content/post title (required — skip rows without one).
- platform: one of ${PLATFORMS}. Map the row's channel to the closest; use Other if none fit.
- unit: the business unit or property (e.g. "Hotels", "Spa", "Restaurants"), if shown.
- owner: the person responsible, if shown.
- stage: one of these keys — ${STAGES}. Map the status column; default IDEA if none.
- format: the content format (Reel, Carousel, Story, Post, Short, Video, Blog, Photo set), if shown.
- publishDate: ISO "YYYY-MM-DD" if a publish/post date is shown. If a date has no year, use the reference year below. Day-first "20/12" means 20 December. Omit if none.
- caption: the caption/copy, if shown.
- link: a URL to the brief, asset or published post, if shown.

Rules:
- One object per post. Keep titles, dates and text EXACTLY as written; never invent a value you cannot see — omit the field instead.
- Return [] if there is nothing usable.`;

export async function extractContentItems(input: {
  text?: string | null;
  image?: GroqImage | null;
  refYear: number;
}): Promise<
  { ok: true; items: ContentDraft[] } | { ok: false; error: string }
> {
  if (!isGroqConfigured()) {
    return {
      ok: false,
      error: "AI import isn't configured (no GROQ_API_KEY on the server).",
    };
  }
  const text = input.text?.trim();
  if (!text && !input.image) {
    return { ok: false, error: "Paste a content plan or attach a screenshot." };
  }

  try {
    const raw = await groqChat({
      system: SYSTEM,
      user: text
        ? `Reference year: ${input.refYear}.\n\nHere is the content plan:\n\n${text}`
        : `Reference year: ${input.refYear}. Read the content plan in the attached image.`,
      image: input.image ?? null,
      jsonMode: !input.image,
      temperature: 0,
    });
    const items = coerceContentList(parseJsonLoose(raw));
    if (items.length === 0) {
      return {
        ok: false,
        error: "Couldn't read any posts. Check each row has a title.",
      };
    }
    return { ok: true, items };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "AI import failed.",
    };
  }
}
