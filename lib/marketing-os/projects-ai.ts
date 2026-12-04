/**
 * AI import for the Project Database. Takes a pasted project list or a
 * screenshot and returns clean project drafts using the shared Groq client.
 * Transcribe-only: it invents nothing.
 */

import {
  groqChat,
  isGroqConfigured,
  parseJsonLoose,
  type GroqImage,
} from "@/lib/weekly/groq";
import {
  coerceProjectList,
  type ProjectDraft,
} from "@/lib/marketing-os/projects";

const SYSTEM = `You read a marketing team's list of projects and return STRICT JSON — an array, nothing else. The input is the user's own list (pasted text, a table, or a screenshot). Transcribe it; do not invent projects.

Return ONLY a JSON array of objects (no prose, no code fences):
[{"name":"…","owner":"…","unit":"…","priority":"High","stage":"Design","status":"On track","progress":55,"due":"YYYY-MM-DD"}]

Fields:
- name: the project name (required — skip rows without one).
- owner: the person responsible, if shown.
- unit: the business unit or property (e.g. "Hotels", "Spa", "Restaurants", "BKDS"), if shown.
- priority: High, Medium or Low.
- stage: the pipeline step (e.g. Brief, Concept, Design, Copy, Review, Scheduling, Live, Reporting, Closed), as written.
- status: On track, At risk, Blocked or Done.
- progress: a whole-number percent 0–100, if shown.
- due: ISO "YYYY-MM-DD". If a date has no year, use the reference year below. Day-first "20/12" means 20 December.

Rules:
- One object per project. Keep names, dates and figures EXACTLY as written; never invent a value you cannot see — omit the field instead.
- Return [] if there is nothing usable.`;

export async function extractMarketingProjects(input: {
  text?: string | null;
  image?: GroqImage | null;
  refYear: number;
}): Promise<
  { ok: true; projects: ProjectDraft[] } | { ok: false; error: string }
> {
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
      error: "Paste your project list or attach a screenshot first.",
    };
  }
  const user = text
    ? `Reference year: ${input.refYear}.\nExtract the projects from this list:\n\n${text}`
    : `Reference year: ${input.refYear}.\nExtract the projects from the attached image.`;
  try {
    const raw = await groqChat({
      system: SYSTEM,
      user,
      image: input.image ?? null,
      jsonMode: !input.image,
      temperature: 0.1,
      maxTokens: 2500,
    });
    const projects = coerceProjectList(parseJsonLoose(raw), input.refYear);
    if (projects.length === 0) {
      return {
        ok: false,
        error:
          "No projects could be read from that — check the text/image and try again.",
      };
    }
    return { ok: true, projects };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "AI import failed.",
    };
  }
}
