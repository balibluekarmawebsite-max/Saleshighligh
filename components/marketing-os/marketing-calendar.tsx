"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List as ListIcon,
  Plus,
  Table as TableIcon,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import {
  bulkCreateMarketingEventsAction,
  createMarketingEventAction,
  deleteMarketingEventAction,
  extractMarketingEventsAction,
  listMarketingEventsAction,
  updateMarketingEventAction,
} from "@/app/marketing-os/calendar/actions";
import {
  UploadControls,
  type UploadImage,
} from "@/components/sales/upload-controls";
import {
  EVENT_TYPE_META,
  MARKETING_EVENT_TYPES,
  WEEKDAYS,
  addMonth,
  dayLabel,
  eventCoversDay,
  eventDayCount,
  eventRangeLabel,
  monthCells,
  monthLabel,
  thisMonth,
  todayYmd,
  typeMeta,
  type EventDraft,
  type MarketingEventRow,
  type MarketingEventType,
} from "@/lib/marketing-os/calendar";
import { cn } from "@/lib/utils";

type ViewMode = "month" | "list" | "table";
type Editor = {
  id: string | null;
  date: string;
  endDate: string;
  type: MarketingEventType;
  title: string;
  unit: string;
  notes: string;
} | null;

const DEFAULT_TYPE: MarketingEventType = "EVENT";

export function MarketingCalendar({ initialMonth }: { initialMonth: string }) {
  const [month, setMonth] = useState(initialMonth);
  const [view, setView] = useState<ViewMode>("month");
  const [events, setEvents] = useState<MarketingEventRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [editor, setEditor] = useState<Editor>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // AI import
  const [importOpen, setImportOpen] = useState(false);
  const [impText, setImpText] = useState("");
  const [impImage, setImpImage] = useState<UploadImage>(null);
  const [impBusy, setImpBusy] = useState<null | "read" | "add">(null);
  const [preview, setPreview] = useState<EventDraft[] | null>(null);
  const [impMsg, setImpMsg] = useState<{ ok: boolean; text: string } | null>(
    null,
  );

  const loadGen = useRef(0);
  const refYear = Number(month.slice(0, 4));

  const load = useCallback(async (ym: string) => {
    const gen = ++loadGen.current;
    setLoading(true);
    const r = await listMarketingEventsAction(ym);
    if (gen !== loadGen.current) return;
    setEvents(r.ok ? (r.events ?? []) : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load(month);
  }, [month, load]);

  const today = todayYmd();

  function openAdd(date: string) {
    setMsg(null);
    setEditor({
      id: null,
      date,
      endDate: "",
      type: DEFAULT_TYPE,
      title: "",
      unit: "",
      notes: "",
    });
  }
  function openEdit(e: MarketingEventRow) {
    setMsg(null);
    setEditor({
      id: e.id,
      date: e.date,
      endDate: e.endDate ?? "",
      type: e.type,
      title: e.title,
      unit: e.unit ?? "",
      notes: e.notes ?? "",
    });
  }

  function saveEditor() {
    if (!editor) return;
    setSaving(true);
    setMsg(null);
    void (async () => {
      try {
        const payload = {
          date: editor.date,
          endDate: editor.endDate || null,
          type: editor.type,
          title: editor.title,
          unit: editor.unit || null,
          notes: editor.notes || null,
        };
        const r = editor.id
          ? await updateMarketingEventAction({ id: editor.id, ...payload })
          : await createMarketingEventAction(payload);
        if (r.ok) {
          setEditor(null);
          await load(month);
        } else {
          setMsg({ ok: false, text: r.message ?? "Could not save." });
        }
      } finally {
        setSaving(false);
      }
    })();
  }

  function removeEvent(id: string) {
    if (!confirm("Delete this event?")) return;
    setSaving(true);
    void (async () => {
      try {
        await deleteMarketingEventAction(id);
        setEditor(null);
        await load(month);
      } finally {
        setSaving(false);
      }
    })();
  }

  function readImport() {
    setImpMsg(null);
    setImpBusy("read");
    void (async () => {
      try {
        const r = await extractMarketingEventsAction({
          text: impText.trim() || null,
          imageBase64: impImage?.base64 ?? null,
          imageMediaType: impImage?.mediaType ?? null,
          refYear,
        });
        if (r.ok && r.events) {
          setPreview(r.events);
          setImpMsg({
            ok: true,
            text: `Read ${r.events.length} event(s) — review, then add.`,
          });
        } else {
          setPreview(null);
          setImpMsg({ ok: false, text: r.error ?? "Could not read that." });
        }
      } finally {
        setImpBusy(null);
      }
    })();
  }

  function addImported() {
    if (!preview || preview.length === 0) return;
    setImpBusy("add");
    void (async () => {
      try {
        const r = await bulkCreateMarketingEventsAction(preview);
        if (r.ok) {
          setImportOpen(false);
          setImpText("");
          setImpImage(null);
          setPreview(null);
          setImpMsg(null);
          setMsg({ ok: true, text: `Added ${r.count} event(s).` });
          await load(month);
        } else {
          setImpMsg({ ok: false, text: r.message ?? "Could not add." });
        }
      } finally {
        setImpBusy(null);
      }
    })();
  }

  const cells = monthCells(month);
  const sorted = [...events].sort(
    (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title),
  );

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMonth(addMonth(month, -1))}
            className="rounded-md border border-glass-border p-1.5 text-muted-foreground hover:text-foreground"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[150px] text-center text-sm font-semibold text-foreground">
            {monthLabel(month)}
          </span>
          <button
            type="button"
            onClick={() => setMonth(addMonth(month, 1))}
            className="rounded-md border border-glass-border p-1.5 text-muted-foreground hover:text-foreground"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setMonth(thisMonth())}
            className="ml-1 rounded-md border border-glass-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            Today
          </button>
        </div>

        {/* View switcher */}
        <div className="flex items-center gap-1 rounded-md border border-glass-border p-0.5">
          {(
            [
              ["month", LayoutGrid, "Month"],
              ["list", ListIcon, "List"],
              ["table", TableIcon, "Table"],
            ] as [ViewMode, typeof LayoutGrid, string][]
          ).map(([v, Icon, label]) => (
            <button
              key={v}
              type="button"
              onClick={() => setView(v)}
              className={cn(
                "flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors",
                view === v
                  ? "bg-brand-teal text-white"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setImportOpen(true);
              setPreview(null);
              setImpMsg(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-brand-teal px-2.5 py-1.5 text-xs font-medium text-brand-teal hover:bg-brand-teal/10"
          >
            <Upload className="h-3.5 w-3.5" /> Import with AI
          </button>
          <button
            type="button"
            onClick={() =>
              openAdd(today.slice(0, 7) === month ? today : `${month}-01`)
            }
            className="inline-flex items-center gap-1.5 rounded-md bg-brand-gold px-2.5 py-1.5 text-xs font-medium text-brand-teal hover:bg-brand-gold/90"
          >
            <Plus className="h-3.5 w-3.5" /> Add event
          </button>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-muted-foreground">
        {EVENT_TYPE_META.map((m) => (
          <span key={m.value} className="flex items-center gap-1.5">
            <span
              className={cn("inline-block h-2.5 w-2.5 rounded-sm", m.chip)}
            />
            {m.label}
          </span>
        ))}
        {msg && (
          <span
            className={cn(
              "ml-auto font-medium",
              msg.ok ? "text-variance-positive" : "text-variance-negative",
            )}
          >
            {msg.text}
          </span>
        )}
      </div>

      {loading ? (
        <div className="rounded-card border border-glass-border bg-glass-strong p-10 text-center text-sm text-muted-foreground shadow-soft backdrop-blur">
          Loading…
        </div>
      ) : view === "month" ? (
        <MonthGrid
          cells={cells}
          events={events}
          today={today}
          onAdd={openAdd}
          onEdit={openEdit}
        />
      ) : view === "list" ? (
        <ListView rows={sorted} onEdit={openEdit} onDelete={removeEvent} />
      ) : (
        <TableView rows={sorted} onEdit={openEdit} onDelete={removeEvent} />
      )}

      {editor && (
        <EventEditor
          editor={editor}
          setEditor={setEditor}
          onSave={saveEditor}
          onDelete={removeEvent}
          saving={saving}
          msg={msg}
        />
      )}

      {importOpen && (
        <ImportPanel
          text={impText}
          onText={setImpText}
          image={impImage}
          onImage={setImpImage}
          onRead={readImport}
          onAdd={addImported}
          onClose={() => setImportOpen(false)}
          busy={impBusy}
          preview={preview}
          msg={impMsg}
        />
      )}
    </div>
  );
}

// ── Month grid ───────────────────────────────────────────────────────────────

function MonthGrid({
  cells,
  events,
  today,
  onAdd,
  onEdit,
}: {
  cells: ReturnType<typeof monthCells>;
  events: MarketingEventRow[];
  today: string;
  onAdd: (ymd: string) => void;
  onEdit: (e: MarketingEventRow) => void;
}) {
  // Match events to each day by coverage so a multi-day event shows on every day
  // it spans, not only its start. Sorted once for stable ordering within a day.
  const sorted = [...events].sort(
    (a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title),
  );

  return (
    <div className="overflow-x-auto rounded-card border border-glass-border bg-glass-strong shadow-soft backdrop-blur">
      <div className="min-w-[760px]">
        <div className="grid grid-cols-7 border-b border-glass-border">
          {WEEKDAYS.map((w) => (
            <div
              key={w}
              className="px-2 py-2 text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
            >
              {w}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((cell, i) => {
            const evs = cell.ymd
              ? sorted.filter((e) => eventCoversDay(e, cell.ymd!))
              : [];
            const isToday = cell.ymd === today;
            return (
              <div
                key={i}
                onClick={() => cell.ymd && onAdd(cell.ymd)}
                className={cn(
                  "border-glass-border/60 min-h-[96px] border-b border-r p-1.5 last:border-r-0",
                  cell.ymd === null
                    ? "bg-background/20"
                    : "cursor-pointer hover:bg-accent/20",
                  i % 7 === 6 && "border-r-0",
                )}
              >
                {cell.day !== null && (
                  <>
                    <div
                      className={cn(
                        "mb-1 flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-medium",
                        isToday
                          ? "bg-brand-teal text-white"
                          : "text-muted-foreground",
                      )}
                    >
                      {cell.day}
                    </div>
                    <div className="space-y-1">
                      {evs.slice(0, 3).map((e) => (
                        <button
                          key={e.id}
                          type="button"
                          title={`${e.title}${
                            e.endDate ? ` (${eventRangeLabel(e)})` : ""
                          }${e.unit ? ` · ${e.unit}` : ""}`}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            onEdit(e);
                          }}
                          className={cn(
                            "block w-full truncate rounded px-1.5 py-0.5 text-left text-[10px] font-medium leading-tight",
                            typeMeta(e.type).chip,
                            e.endDate && "border-l-2 border-current",
                          )}
                        >
                          {e.title}
                        </button>
                      ))}
                      {evs.length > 3 && (
                        <div className="px-1 text-[10px] text-muted-foreground">
                          +{evs.length - 3} more
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ── List + Table ─────────────────────────────────────────────────────────────

function Pill({ type }: { type: MarketingEventType }) {
  const m = typeMeta(type);
  return (
    <span
      className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium", m.chip)}
    >
      {m.label}
    </span>
  );
}

function EmptyMonth() {
  return (
    <div className="rounded-card border border-glass-border bg-glass-strong p-10 text-center text-sm text-muted-foreground shadow-soft backdrop-blur">
      No events this month. Click a day, or use “Add event”.
    </div>
  );
}

function ListView({
  rows,
  onEdit,
  onDelete,
}: {
  rows: MarketingEventRow[];
  onEdit: (e: MarketingEventRow) => void;
  onDelete: (id: string) => void;
}) {
  if (rows.length === 0) return <EmptyMonth />;
  return (
    <div className="rounded-card border border-glass-border bg-glass-strong p-2 shadow-soft backdrop-blur">
      <ul className="divide-glass-border/60 divide-y">
        {rows.map((e) => (
          <li key={e.id} className="flex items-center gap-3 p-2.5">
            <span className="w-24 shrink-0 whitespace-nowrap text-xs font-medium tabular-nums text-muted-foreground">
              {e.endDate ? eventRangeLabel(e) : dayLabel(e.date)}
            </span>
            <Pill type={e.type} />
            <button
              type="button"
              onClick={() => onEdit(e)}
              className="min-w-0 flex-1 truncate text-left text-sm text-foreground hover:underline"
            >
              {e.title}
            </button>
            {e.unit && (
              <span className="shrink-0 text-xs text-muted-foreground">
                {e.unit}
              </span>
            )}
            <button
              type="button"
              onClick={() => onDelete(e.id)}
              className="shrink-0 rounded p-1 text-variance-negative hover:bg-variance-negative/10"
              aria-label="Delete"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TableView({
  rows,
  onEdit,
  onDelete,
}: {
  rows: MarketingEventRow[];
  onEdit: (e: MarketingEventRow) => void;
  onDelete: (id: string) => void;
}) {
  if (rows.length === 0) return <EmptyMonth />;
  return (
    <div className="overflow-x-auto rounded-card border border-glass-border bg-glass-strong shadow-soft backdrop-blur">
      <table className="w-full min-w-[560px] text-sm">
        <thead>
          <tr className="border-b border-glass-border text-left text-xs font-medium text-muted-foreground">
            <th className="px-3 py-2">Date</th>
            <th className="px-3 py-2">Type</th>
            <th className="px-3 py-2">Title</th>
            <th className="px-3 py-2">Unit</th>
            <th className="px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <tr
              key={e.id}
              className="border-glass-border/60 border-b last:border-0"
            >
              <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted-foreground">
                {e.endDate ? eventRangeLabel(e) : dayLabel(e.date)}
              </td>
              <td className="px-3 py-2">
                <Pill type={e.type} />
              </td>
              <td className="px-3 py-2">
                <button
                  type="button"
                  onClick={() => onEdit(e)}
                  className="text-left font-medium text-foreground hover:underline"
                >
                  {e.title}
                </button>
              </td>
              <td className="px-3 py-2 text-muted-foreground">
                {e.unit ?? "—"}
              </td>
              <td className="px-3 py-2 text-right">
                <button
                  type="button"
                  onClick={() => onDelete(e.id)}
                  className="rounded p-1 text-variance-negative hover:bg-variance-negative/10"
                  aria-label="Delete"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Editor modal ─────────────────────────────────────────────────────────────

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-muted-foreground">
      {label}
      {children}
    </label>
  );
}

const inputClass =
  "rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-brand-teal focus:outline-none";

function EventEditor({
  editor,
  setEditor,
  onSave,
  onDelete,
  saving,
  msg,
}: {
  editor: NonNullable<Editor>;
  setEditor: (e: Editor) => void;
  onSave: () => void;
  onDelete: (id: string) => void;
  saving: boolean;
  msg: { ok: boolean; text: string } | null;
}) {
  const set = (patch: Partial<NonNullable<Editor>>) =>
    setEditor({ ...editor, ...patch });
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={() => !saving && setEditor(null)}
    >
      <div
        className="w-full max-w-md rounded-card border border-border bg-card p-5 shadow-soft"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">
            {editor.id ? "Edit event" : "New event"}
          </h3>
          <button
            type="button"
            onClick={() => setEditor(null)}
            className="rounded p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start date">
              <input
                type="date"
                value={editor.date}
                onChange={(e) =>
                  set({
                    date: e.target.value,
                    // Keep the end on/after the new start.
                    endDate:
                      editor.endDate && editor.endDate < e.target.value
                        ? ""
                        : editor.endDate,
                  })
                }
                className={inputClass}
              />
            </Field>
            <Field label="End date (optional)">
              <input
                type="date"
                value={editor.endDate}
                min={editor.date || undefined}
                onChange={(e) => set({ endDate: e.target.value })}
                className={inputClass}
              />
            </Field>
          </div>
          {editor.endDate && editor.endDate > editor.date ? (
            <p className="-mt-1 text-[11px] text-muted-foreground">
              Spans{" "}
              {eventRangeLabel({
                date: editor.date,
                endDate: editor.endDate,
              })}{" "}
              ·{" "}
              {eventDayCount({ date: editor.date, endDate: editor.endDate })}{" "}
              days
            </p>
          ) : (
            <p className="-mt-1 text-[11px] text-muted-foreground">
              Leave the end date blank for a single-day event.
            </p>
          )}
          <Field label="Type">
            <select
              value={editor.type}
              onChange={(e) =>
                set({ type: e.target.value as MarketingEventType })
              }
              className={inputClass}
            >
              {MARKETING_EVENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {typeMeta(t).label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Title">
            <input
              value={editor.title}
              onChange={(e) => set({ title: e.target.value })}
              placeholder="e.g. NYE Gala campaign assets due"
              autoFocus
              className={inputClass}
            />
          </Field>
          <Field label="Unit (optional)">
            <input
              value={editor.unit}
              onChange={(e) => set({ unit: e.target.value })}
              placeholder="Hotels / Spa / Restaurants / BKDS…"
              className={inputClass}
            />
          </Field>
          <Field label="Notes (optional)">
            <textarea
              value={editor.notes}
              onChange={(e) => set({ notes: e.target.value })}
              rows={2}
              className={inputClass}
            />
          </Field>
          {msg && !msg.ok && (
            <p className="text-xs text-variance-negative">{msg.text}</p>
          )}
        </div>
        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={onSave}
            disabled={saving || !editor.title.trim()}
            className="rounded-md bg-brand-gold px-4 py-2 text-sm font-medium text-brand-teal hover:bg-brand-gold/90 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save"}
          </button>
          {editor.id && (
            <button
              type="button"
              onClick={() => onDelete(editor.id!)}
              disabled={saving}
              className="inline-flex items-center gap-1 rounded-md border border-variance-negative/40 px-3 py-2 text-sm font-medium text-variance-negative hover:bg-variance-negative/10 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditor(null)}
            disabled={saving}
            className="ml-auto text-sm text-muted-foreground hover:text-foreground"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

// ── AI import panel ──────────────────────────────────────────────────────────

function ImportPanel({
  text,
  onText,
  image,
  onImage,
  onRead,
  onAdd,
  onClose,
  busy,
  preview,
  msg,
}: {
  text: string;
  onText: (v: string) => void;
  image: UploadImage;
  onImage: (v: UploadImage) => void;
  onRead: () => void;
  onAdd: () => void;
  onClose: () => void;
  busy: null | "read" | "add";
  preview: EventDraft[] | null;
  msg: { ok: boolean; text: string } | null;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={() => !busy && onClose()}
    >
      <div
        className="w-full max-w-lg rounded-card border border-border bg-card p-5 shadow-soft"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground">
            Import events with AI
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mb-3 text-xs text-muted-foreground">
          Paste a list of events (one per line — a date, a title, optionally a
          type and unit) or attach a screenshot, then read with AI. You can
          review everything before it&rsquo;s added.
        </p>
        <UploadControls
          compact
          placeholder={
            "e.g.\n5 Dec — Influencer visit @baligram (Hotels)\n18 Dec — Wellness retreat promo (campaign)\n31 Dec — New Year's Eve Gala (event)"
          }
          text={text}
          onText={onText}
          image={image}
          onImage={onImage}
          onCompile={onRead}
          working={busy === "read"}
          disabled={busy !== null}
        />
        {msg && (
          <p
            className={cn(
              "mt-2 text-xs",
              msg.ok ? "text-variance-positive" : "text-variance-negative",
            )}
          >
            {msg.text}
          </p>
        )}
        {preview && preview.length > 0 && (
          <div className="mt-3 max-h-56 overflow-y-auto rounded-md border border-border">
            <table className="w-full text-xs">
              <tbody>
                {preview.map((e, i) => (
                  <tr
                    key={i}
                    className="border-b border-border/60 last:border-0"
                  >
                    <td className="whitespace-nowrap px-2 py-1.5 tabular-nums text-muted-foreground">
                      {e.endDate ? eventRangeLabel(e) : dayLabel(e.date)}
                    </td>
                    <td className="px-2 py-1.5">
                      <Pill type={e.type} />
                    </td>
                    <td className="px-2 py-1.5 text-foreground">{e.title}</td>
                    <td className="px-2 py-1.5 text-muted-foreground">
                      {e.unit ?? ""}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="mt-4 flex items-center gap-2">
          <button
            type="button"
            onClick={onAdd}
            disabled={busy !== null || !preview || preview.length === 0}
            className="rounded-md bg-brand-gold px-4 py-2 text-sm font-medium text-brand-teal hover:bg-brand-gold/90 disabled:opacity-50"
          >
            {busy === "add"
              ? "Adding…"
              : preview
                ? `Add ${preview.length} event(s)`
                : "Add events"}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={busy !== null}
            className="ml-auto text-sm text-muted-foreground hover:text-foreground"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
