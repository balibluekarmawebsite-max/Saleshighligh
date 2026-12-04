/**
 * AI import for the Budget Planner. Takes a pasted budget table or a screenshot
 * and returns clean planned budget lines (unit × channel × planned [+ actual])
 * using the shared Groq client. Transcribe-only: it invents nothing.
 */

import {
  groqChat,
  isGroqConfigured,
  parseJsonLoose,
  type GroqImage,
} from "@/lib/weekly/groq";
import {
  BUDGET_CHANNELS,
  BUDGET_UNITS,
  coerceBudgetDraftList,
  type BudgetPlanDraft,
} from "@/lib/marketing-os/budget";

const CHANNEL_HINT = BUDGET_CHANNELS.map((c) => `${c.label} → ${c.key}`).join(
  ", ",
);
const UNIT_HINT = BUDGET_UNITS.map((u) => `${u.label} → ${u.key}`).join(", ");

const SYSTEM = `You read a marketing team's planned budget and return STRICT JSON — an array, nothing else. The input is the user's own budget (pasted text, a table, or a screenshot). Transcribe it; do not invent figures.

Return ONLY a JSON array of objects (no prose, no code fences):
[{"unit":"HOTELS","channel":"META","planned":90000000,"actual":82000000}]

Fields:
- channel: one of these keys — ${CHANNEL_HINT}. Map the row's channel name to the closest key; use OTHER if none fit.
- unit: one of these keys — ${UNIT_HINT}. If the budget is not split by unit, use GROUP.
- planned: the PLANNED budget as a plain number in full rupiah (expand "90.0 M" → 90000000, "1,5 jt" → 1500000). Required — skip rows with no planned amount.
- actual: the SPENT/actual amount in full rupiah, if the table shows one. Omit it if not shown. (Ad channels Meta/Google/OpenAI pull actuals automatically, so actual is only useful for other channels.)

Rules:
- One object per budget line. Keep figures EXACTLY as written; never invent a value you cannot see — omit the field instead.
- Numbers are Indonesian Rupiah. "Rp" and thousand separators may appear; return a bare integer.
- Return [] if there is nothing usable.`;

export async function extractBudgetPlan(input: {
  text?: string | null;
  image?: GroqImage | null;
}): Promise<
  { ok: true; lines: BudgetPlanDraft[] } | { ok: false; error: string }
> {
  if (!isGroqConfigured()) {
    return {
      ok: false,
      error: "AI import isn't configured (no GROQ_API_KEY on the server).",
    };
  }
  const text = input.text?.trim();
  if (!text && !input.image) {
    return { ok: false, error: "Paste a budget table or attach a screenshot." };
  }

  try {
    const raw = await groqChat({
      system: SYSTEM,
      user: text
        ? `Here is the planned budget:\n\n${text}`
        : "Read the planned budget in the attached image.",
      image: input.image ?? null,
      jsonMode: !input.image,
      temperature: 0,
    });
    const lines = coerceBudgetDraftList(parseJsonLoose(raw));
    if (lines.length === 0) {
      return {
        ok: false,
        error:
          "Couldn't read any budget lines. Check the table has a channel and a planned amount per row.",
      };
    }
    return { ok: true, lines };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "AI import failed.",
    };
  }
}
