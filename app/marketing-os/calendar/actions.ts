"use server";

import { revalidatePath } from "next/cache";

import { logAudit } from "@/lib/audit";
import { canAccessMarketingOs, getCurrentUser } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import {
  normalizeEventDraft,
  type EventDraft,
  type MarketingEventRow,
} from "@/lib/marketing-os/calendar";
import { extractMarketingEvents } from "@/lib/marketing-os/calendar-ai";
import { listEventsInMonth, ymdToDate } from "@/lib/marketing-os/calendar-data";

async function requireAccess(): Promise<boolean> {
  const me = await getCurrentUser();
  return canAccessMarketingOs(me);
}

export interface EventsResult {
  ok: boolean;
  error?: string;
  events?: MarketingEventRow[];
}

/** List the events in one "YYYY-MM" month. */
export async function listMarketingEventsAction(
  ym: string,
): Promise<EventsResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Marketing OS." };
  if (!/^\d{4}-\d{2}$/.test(ym)) return { ok: false, error: "Invalid month." };
  return { ok: true, events: await listEventsInMonth(ym) };
}

export interface SaveResult {
  ok: boolean;
  message?: string;
}

/** Create one event. */
export async function createMarketingEventAction(
  input: EventDraft,
): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Marketing OS." };
  const draft = normalizeEventDraft(input);
  if (!draft)
    return { ok: false, message: "An event needs a title and a valid date." };
  await prisma.marketingEvent.create({
    data: {
      date: ymdToDate(draft.date),
      endDate: draft.endDate ? ymdToDate(draft.endDate) : null,
      type: draft.type,
      title: draft.title,
      unit: draft.unit,
      notes: draft.notes,
    },
  });
  await logAudit("mos_event_create", draft.date, { type: draft.type }).catch(
    () => {},
  );
  revalidatePath("/marketing-os/calendar");
  return { ok: true };
}

/** Update one event by id. */
export async function updateMarketingEventAction(
  input: { id: string } & EventDraft,
): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Marketing OS." };
  const draft = normalizeEventDraft(input);
  if (!draft)
    return { ok: false, message: "An event needs a title and a valid date." };
  if (!input.id) return { ok: false, message: "Missing event id." };
  try {
    await prisma.marketingEvent.update({
      where: { id: input.id },
      data: {
        date: ymdToDate(draft.date),
        endDate: draft.endDate ? ymdToDate(draft.endDate) : null,
        type: draft.type,
        title: draft.title,
        unit: draft.unit,
        notes: draft.notes,
      },
    });
  } catch {
    return { ok: false, message: "That event no longer exists." };
  }
  await logAudit("mos_event_update", draft.date, { id: input.id }).catch(
    () => {},
  );
  revalidatePath("/marketing-os/calendar");
  return { ok: true };
}

/** Delete one event by id. */
export async function deleteMarketingEventAction(
  id: string,
): Promise<SaveResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Marketing OS." };
  if (!id) return { ok: false, message: "Missing event id." };
  await prisma.marketingEvent.deleteMany({ where: { id } });
  await logAudit("mos_event_delete", id, {}).catch(() => {});
  revalidatePath("/marketing-os/calendar");
  return { ok: true };
}

export interface ExtractResult {
  ok: boolean;
  error?: string;
  events?: EventDraft[];
}

/** AI-read a pasted/screenshotted event list (preview only — nothing is written). */
export async function extractMarketingEventsAction(input: {
  text?: string | null;
  imageBase64?: string | null;
  imageMediaType?: string | null;
  refYear: number;
}): Promise<ExtractResult> {
  if (!(await requireAccess()))
    return { ok: false, error: "No access to Marketing OS." };
  const image =
    input.imageBase64 && input.imageMediaType
      ? { data: input.imageBase64, mediaType: input.imageMediaType }
      : null;
  const r = await extractMarketingEvents({
    text: input.text,
    image,
    refYear: input.refYear,
  });
  return r.ok ? { ok: true, events: r.events } : { ok: false, error: r.error };
}

export interface BulkResult {
  ok: boolean;
  message?: string;
  count?: number;
}

/** Insert many events at once (from the AI import preview). */
export async function bulkCreateMarketingEventsAction(
  drafts: EventDraft[],
): Promise<BulkResult> {
  if (!(await requireAccess()))
    return { ok: false, message: "No access to Marketing OS." };
  const clean = (drafts ?? [])
    .map(normalizeEventDraft)
    .filter((d): d is EventDraft => d !== null);
  if (clean.length === 0)
    return { ok: false, message: "No valid events to add." };
  await prisma.marketingEvent.createMany({
    data: clean.map((d) => ({
      date: ymdToDate(d.date),
      endDate: d.endDate ? ymdToDate(d.endDate) : null,
      type: d.type,
      title: d.title,
      unit: d.unit,
      notes: d.notes,
    })),
  });
  await logAudit("mos_event_bulk", String(clean.length), {}).catch(() => {});
  revalidatePath("/marketing-os/calendar");
  return { ok: true, count: clean.length };
}
