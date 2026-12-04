"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CalendarPlus,
  LayoutGrid,
  Plus,
  Sparkles,
  Table2,
  Trash2,
  X,
} from "lucide-react";

import {
  UploadControls,
  type UploadImage,
} from "@/components/sales/upload-controls";
import {
  CONTENT_FORMATS,
  CONTENT_PLATFORMS,
  CONTENT_STAGES,
  contentFacets,
  filterContent,
  groupByStage,
  platformMeta,
  stageLabel,
  type ContentDraft,
  type ContentItemRow,
} from "@/lib/marketing-os/content";
import { cn } from "@/lib/utils";
import {
  addContentToCalendarAction,
  bulkCreateContentAction,
  createContentAction,
  deleteContentAction,
  extractContentAction,
  listContentAction,
  moveContentAction,
  updateContentAction,
} from "@/app/marketing-os/content/actions";

const MON = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
function fmtDate(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d} ${MON[Number(m) - 1] ?? m}`;
}

interface Form {
  title: string;
  platform: string;
  unit: string;
  owner: string;
  stage: string;
  format: string;
  publishDate: string;
  caption: string;
  link: string;
}
function emptyForm(): Form {
  return {
    title: "",
    platform: "Instagram",
    unit: "",
    owner: "",
    stage: "IDEA",
    format: "",
    publishDate: "",
    caption: "",
    link: "",
  };
}
function formFrom(i: ContentItemRow): Form {
  return {
    title: i.title,
    platform: i.platform,
    unit: i.unit ?? "",
    owner: i.owner ?? "",
    stage: i.stage,
    format: i.format ?? "",
    publishDate: i.publishDate ?? "",
    caption: i.caption ?? "",
    link: i.link ?? "",
  };
}
function toDraft(f: Form): ContentDraft {
  return {
    title: f.title,
    platform: f.platform,
    unit: f.unit || null,
    owner: f.owner || null,
    stage: f.stage,
    format: f.format || null,
    publishDate: f.publishDate || null,
    caption: f.caption || null,
    link: f.link || null,
  };
}

export function ContentBoard() {
  const [items, setItems] = useState<ContentItemRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"board" | "table">("board");
  const [filters, setFilters] = useState({
    platform: "ALL",
    unit: "ALL",
    owner: "ALL",
  });
  const [editor, setEditor] = useState<{
    id: string | null;
    form: Form;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);

  const [impOpen, setImpOpen] = useState(false);
  const [impText, setImpText] = useState("");
  const [impImage, setImpImage] = useState<UploadImage>(null);
  const [impBusy, setImpBusy] = useState(false);
  const [preview, setPreview] = useState<ContentDraft[] | null>(null);

  const load = useCallback(async () => {
    const r = await listContentAction();
    if (r.ok && r.items) setItems(r.items);
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const facets = contentFacets(items);
  const filtered = filterContent(items, filters);
  const columns = groupByStage(filtered);

  function onDrop(stage: string) {
    const id = dragId;
    setDragId(null);
    setDragOver(null);
    if (!id) return;
    const it = items.find((x) => x.id === id);
    if (!it || it.stage === stage) return;
    setItems((prev) => prev.map((x) => (x.id === id ? { ...x, stage } : x)));
    void moveContentAction({ id, stage }).then((r) => {
      if (!r.ok) void load();
    });
  }

  async function save() {
    if (!editor) return;
    if (!editor.form.title.trim()) {
      setMsg({ ok: false, text: "A title is required." });
      return;
    }
    setSaving(true);
    const draft = toDraft(editor.form);
    const r = editor.id
      ? await updateContentAction({ id: editor.id, draft })
      : await createContentAction(draft);
    if (r.ok && r.items) {
      setItems(r.items);
      setEditor(null);
      setMsg({ ok: true, text: editor.id ? "Updated." : "Added." });
    } else {
      setMsg({ ok: false, text: r.error ?? "Could not save." });
    }
    setSaving(false);
  }

  async function remove() {
    if (!editor?.id) return;
    setSaving(true);
    const r = await deleteContentAction(editor.id);
    if (r.ok && r.items) {
      setItems(r.items);
      setEditor(null);
      setMsg({ ok: true, text: "Deleted." });
    } else {
      setMsg({ ok: false, text: r.error ?? "Could not delete." });
    }
    setSaving(false);
  }

  async function toCalendar() {
    if (!editor?.id) return;
    const r = await addContentToCalendarAction(editor.id);
    setMsg({ ok: r.ok, text: r.message ?? "" });
  }

  async function runImport() {
    setImpBusy(true);
    setMsg(null);
    const r = await extractContentAction({
      text: impText.trim() || null,
      image: impImage
        ? { data: impImage.base64, mediaType: impImage.mediaType }
        : null,
      refYear: new Date().getFullYear(),
    });
    if (r.ok && r.items) setPreview(r.items);
    else setMsg({ ok: false, text: r.error ?? "AI import failed." });
    setImpBusy(false);
  }

  async function confirmImport() {
    if (!preview) return;
    setImpBusy(true);
    const r = await bulkCreateContentAction(preview);
    if (r.ok && r.items) {
      setItems(r.items);
      setImpOpen(false);
      setPreview(null);
      setImpText("");
      setImpImage(null);
      setMsg({
        ok: true,
        text: `Added ${r.added} post${r.added === 1 ? "" : "s"}.`,
      });
    } else {
      setMsg({ ok: false, text: r.error ?? "Could not add." });
    }
    setImpBusy(false);
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <section className="flex flex-wrap items-center gap-2">
        <Select
          label="Platform"
          value={filters.platform}
          onChange={(platform) => setFilters((f) => ({ ...f, platform }))}
          options={["ALL", ...CONTENT_PLATFORMS.map((p) => p.key)]}
          allLabel="All platforms"
        />
        <Select
          label="Unit"
          value={filters.unit}
          onChange={(unit) => setFilters((f) => ({ ...f, unit }))}
          options={["ALL", ...facets.units]}
          allLabel="All units"
        />
        <Select
          label="Owner"
          value={filters.owner}
          onChange={(owner) => setFilters((f) => ({ ...f, owner }))}
          options={["ALL", ...facets.owners]}
          allLabel="Everyone"
        />
        <span className="ml-auto flex items-center gap-2">
          <div className="flex rounded-md border border-glass-border bg-glass-strong p-0.5 shadow-soft">
            <button
              type="button"
              onClick={() => setView("board")}
              className={cn(
                "flex items-center gap-1 rounded px-2 py-1 text-xs font-medium",
                view === "board"
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground",
              )}
            >
              <LayoutGrid className="h-3.5 w-3.5" /> Board
            </button>
            <button
              type="button"
              onClick={() => setView("table")}
              className={cn(
                "flex items-center gap-1 rounded px-2 py-1 text-xs font-medium",
                view === "table"
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground",
              )}
            >
              <Table2 className="h-3.5 w-3.5" /> Table
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              setImpOpen(true);
              setPreview(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-glass-border bg-glass-strong px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-soft backdrop-blur transition-colors hover:text-foreground"
          >
            <Sparkles className="h-3.5 w-3.5" /> Import with AI
          </button>
          <button
            type="button"
            onClick={() => setEditor({ id: null, form: emptyForm() })}
            className="inline-flex items-center gap-1.5 rounded-md bg-brand-teal px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" /> New post
          </button>
        </span>
      </section>

      {msg && (
        <p
          className={cn(
            "rounded-md border px-3 py-2 text-sm",
            msg.ok
              ? "border-variance-positive/30 bg-variance-positive/10 text-variance-positive"
              : "border-variance-negative/30 bg-variance-negative/10 text-variance-negative",
          )}
        >
          {msg.text}
        </p>
      )}

      {loading ? (
        <p className="py-10 text-center text-sm text-muted-foreground">
          Loading…
        </p>
      ) : items.length === 0 ? (
        <div className="rounded-card border border-dashed border-glass-border bg-glass-strong p-10 text-center shadow-soft backdrop-blur">
          <p className="text-sm font-semibold text-foreground">
            No content yet
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
            Add your first post or import a content plan with AI. Cards move
            Idea → In Progress → Review → Scheduled → Published.
          </p>
        </div>
      ) : view === "board" ? (
        <div className="overflow-x-auto pb-2">
          <div className="flex min-w-[980px] gap-4">
            {columns.map((col) => {
              const isReview = col.key === "REVIEW";
              return (
                <div
                  key={col.key}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragOver(col.key);
                  }}
                  onDragLeave={() =>
                    setDragOver((d) => (d === col.key ? null : d))
                  }
                  onDrop={(e) => {
                    e.preventDefault();
                    onDrop(col.key);
                  }}
                  className={cn(
                    "flex w-64 shrink-0 flex-col rounded-card border bg-glass-strong shadow-soft backdrop-blur transition-colors",
                    dragOver === col.key
                      ? "border-brand-teal"
                      : "border-glass-border",
                  )}
                >
                  <div
                    className={cn(
                      "flex items-center justify-between border-b px-3 py-2",
                      isReview
                        ? "border-[hsl(var(--brand-gold))]/40"
                        : "border-glass-border",
                    )}
                  >
                    <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                      {col.label}
                      {isReview && col.items.length > 0 && (
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-[hsl(var(--brand-gold))]"
                          title="Review is the usual bottleneck"
                        />
                      )}
                    </p>
                    <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                      {col.items.length}
                    </span>
                  </div>
                  <div className="min-h-[60px] space-y-2 p-2">
                    {col.items.length === 0 ? (
                      <p className="px-1 py-4 text-center text-[11px] text-muted-foreground">
                        —
                      </p>
                    ) : (
                      col.items.map((c) => (
                        <ContentCard
                          key={c.id}
                          c={c}
                          onDragStart={() => setDragId(c.id)}
                          onClick={() =>
                            setEditor({ id: c.id, form: formFrom(c) })
                          }
                        />
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <ContentTable
          items={filtered}
          onEdit={(c) => setEditor({ id: c.id, form: formFrom(c) })}
        />
      )}

      {editor && (
        <EditorModal
          editor={editor}
          saving={saving}
          onChange={(form) => setEditor((e) => (e ? { ...e, form } : e))}
          onClose={() => setEditor(null)}
          onSave={save}
          onDelete={remove}
          onCalendar={toCalendar}
        />
      )}

      {impOpen && (
        <ImportModal
          text={impText}
          onText={setImpText}
          image={impImage}
          onImage={setImpImage}
          busy={impBusy}
          preview={preview}
          onRun={runImport}
          onConfirm={confirmImport}
          onClose={() => {
            setImpOpen(false);
            setPreview(null);
          }}
        />
      )}
    </div>
  );
}

function ContentCard({
  c,
  onDragStart,
  onClick,
}: {
  c: ContentItemRow;
  onDragStart: () => void;
  onClick: () => void;
}) {
  const meta = platformMeta(c.platform);
  return (
    <button
      type="button"
      draggable
      onDragStart={(e) => {
        onDragStart();
        e.dataTransfer.effectAllowed = "move";
      }}
      onClick={onClick}
      className="w-full cursor-grab rounded-md border border-glass-border bg-background/50 p-2.5 text-left transition-colors hover:border-brand-teal/50 active:cursor-grabbing"
    >
      <p className="text-xs font-medium leading-snug text-foreground">
        {c.title}
      </p>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <span
          className={cn(
            "rounded px-1.5 py-0.5 text-[10px] font-medium",
            meta.chip,
          )}
        >
          {meta.label}
        </span>
        <span className="truncate text-[11px] text-muted-foreground">
          {[c.unit, c.owner].filter(Boolean).join(" · ") || "—"}
        </span>
      </div>
      {(c.publishDate || c.format) && (
        <div className="mt-1.5 flex items-center gap-2 text-[10px] text-muted-foreground">
          {c.publishDate && (
            <span className="rounded bg-secondary px-1.5 py-0.5 font-medium tabular-nums">
              {fmtDate(c.publishDate)}
            </span>
          )}
          {c.format && <span>{c.format}</span>}
        </div>
      )}
    </button>
  );
}

function ContentTable({
  items,
  onEdit,
}: {
  items: ContentItemRow[];
  onEdit: (c: ContentItemRow) => void;
}) {
  return (
    <div className="overflow-x-auto rounded-card border border-glass-border bg-glass-strong p-2 shadow-soft backdrop-blur">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th className="px-2 py-2 font-medium">Title</th>
            <th className="px-2 py-2 font-medium">Platform</th>
            <th className="px-2 py-2 font-medium">Unit</th>
            <th className="px-2 py-2 font-medium">Owner</th>
            <th className="px-2 py-2 font-medium">Stage</th>
            <th className="px-2 py-2 font-medium">Publish</th>
          </tr>
        </thead>
        <tbody>
          {items.map((c) => {
            const meta = platformMeta(c.platform);
            return (
              <tr
                key={c.id}
                onClick={() => onEdit(c)}
                className="border-glass-border/60 cursor-pointer border-t hover:bg-accent/40"
              >
                <td className="px-2 py-2 font-medium text-foreground">
                  {c.title}
                </td>
                <td className="px-2 py-2">
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 text-[10px] font-medium",
                      meta.chip,
                    )}
                  >
                    {meta.label}
                  </span>
                </td>
                <td className="px-2 py-2 text-muted-foreground">
                  {c.unit ?? "—"}
                </td>
                <td className="px-2 py-2 text-muted-foreground">
                  {c.owner ?? "—"}
                </td>
                <td className="px-2 py-2 text-muted-foreground">
                  {stageLabel(c.stage)}
                </td>
                <td className="px-2 py-2 tabular-nums text-muted-foreground">
                  {c.publishDate ? fmtDate(c.publishDate) : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function EditorModal({
  editor,
  saving,
  onChange,
  onClose,
  onSave,
  onDelete,
  onCalendar,
}: {
  editor: { id: string | null; form: Form };
  saving: boolean;
  onChange: (f: Form) => void;
  onClose: () => void;
  onSave: () => void;
  onDelete: () => void;
  onCalendar: () => void;
}) {
  const f = editor.form;
  const set = (patch: Partial<Form>) => onChange({ ...f, ...patch });
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 backdrop-blur-sm">
      <div className="mt-10 w-full max-w-lg rounded-card border border-glass-border bg-background p-5 shadow-soft">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-foreground">
            {editor.id ? "Edit post" : "New post"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="space-y-3">
          <Field label="Title">
            <input
              value={f.title}
              onChange={(e) => set({ title: e.target.value })}
              className="w-full rounded-md border border-glass-border bg-card px-3 py-2 text-sm outline-none focus:border-brand-teal"
              placeholder="e.g. NYE countdown Reel series"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Platform">
              <select
                value={f.platform}
                onChange={(e) => set({ platform: e.target.value })}
                className="w-full rounded-md border border-glass-border bg-card px-2 py-2 text-sm outline-none focus:border-brand-teal"
              >
                {CONTENT_PLATFORMS.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Stage">
              <select
                value={f.stage}
                onChange={(e) => set({ stage: e.target.value })}
                className="w-full rounded-md border border-glass-border bg-card px-2 py-2 text-sm outline-none focus:border-brand-teal"
              >
                {CONTENT_STAGES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Unit">
              <input
                value={f.unit}
                onChange={(e) => set({ unit: e.target.value })}
                className="w-full rounded-md border border-glass-border bg-card px-3 py-2 text-sm outline-none focus:border-brand-teal"
                placeholder="Hotels / Spa / …"
              />
            </Field>
            <Field label="Owner">
              <input
                value={f.owner}
                onChange={(e) => set({ owner: e.target.value })}
                className="w-full rounded-md border border-glass-border bg-card px-3 py-2 text-sm outline-none focus:border-brand-teal"
                placeholder="Person in charge"
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Format">
              <input
                value={f.format}
                onChange={(e) => set({ format: e.target.value })}
                list="content-formats"
                className="w-full rounded-md border border-glass-border bg-card px-3 py-2 text-sm outline-none focus:border-brand-teal"
                placeholder="Reel / Carousel / …"
              />
              <datalist id="content-formats">
                {CONTENT_FORMATS.map((x) => (
                  <option key={x} value={x} />
                ))}
              </datalist>
            </Field>
            <Field label="Publish date">
              <input
                type="date"
                value={f.publishDate}
                onChange={(e) => set({ publishDate: e.target.value })}
                className="w-full rounded-md border border-glass-border bg-card px-3 py-2 text-sm outline-none focus:border-brand-teal"
              />
            </Field>
          </div>
          <Field label="Caption / notes">
            <textarea
              value={f.caption}
              onChange={(e) => set({ caption: e.target.value })}
              rows={2}
              className="w-full rounded-md border border-glass-border bg-card px-3 py-2 text-sm outline-none focus:border-brand-teal"
            />
          </Field>
          <Field label="Link (brief / asset / published post)">
            <input
              value={f.link}
              onChange={(e) => set({ link: e.target.value })}
              className="w-full rounded-md border border-glass-border bg-card px-3 py-2 text-sm outline-none focus:border-brand-teal"
              placeholder="https://…"
            />
          </Field>
        </div>
        <div className="mt-4 flex items-center gap-2">
          {editor.id && (
            <>
              <button
                type="button"
                onClick={onDelete}
                disabled={saving}
                className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-sm font-medium text-variance-negative hover:bg-variance-negative/10 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4" /> Delete
              </button>
              {f.publishDate && (
                <button
                  type="button"
                  onClick={onCalendar}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-sm font-medium text-muted-foreground hover:bg-accent/60 hover:text-foreground"
                >
                  <CalendarPlus className="h-4 w-4" /> Add to calendar
                </button>
              )}
            </>
          )}
          <button
            type="button"
            onClick={onSave}
            disabled={saving}
            className="ml-auto rounded-md bg-brand-teal px-4 py-1.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {saving ? "Saving…" : editor.id ? "Save" : "Add post"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ImportModal({
  text,
  onText,
  image,
  onImage,
  busy,
  preview,
  onRun,
  onConfirm,
  onClose,
}: {
  text: string;
  onText: (v: string) => void;
  image: UploadImage;
  onImage: (v: UploadImage) => void;
  busy: boolean;
  preview: ContentDraft[] | null;
  onRun: () => void;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 backdrop-blur-sm">
      <div className="mt-10 w-full max-w-lg rounded-card border border-glass-border bg-background p-5 shadow-soft">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-foreground">
            Import content with AI
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-muted-foreground hover:text-foreground"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {preview ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {preview.length} post{preview.length === 1 ? "" : "s"} read —
              review, then add.
            </p>
            <ul className="max-h-64 space-y-1.5 overflow-y-auto">
              {preview.map((d, i) => (
                <li
                  key={i}
                  className="flex items-center justify-between gap-2 rounded-md border border-glass-border bg-card px-2.5 py-1.5 text-sm"
                >
                  <span className="min-w-0 truncate text-foreground">
                    {d.title}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {d.platform} · {stageLabel(d.stage)}
                    {d.publishDate ? ` · ${fmtDate(d.publishDate)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={onConfirm}
              disabled={busy}
              className="w-full rounded-md bg-brand-teal px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy
                ? "Adding…"
                : `Add ${preview.length} post${preview.length === 1 ? "" : "s"}`}
            </button>
          </div>
        ) : (
          <UploadControls
            placeholder="Paste a content plan — one post per line, e.g. 'NYE Reel — Instagram — Hotels — Agnes — 31/12 — Scheduled'"
            text={text}
            onText={onText}
            image={image}
            onImage={onImage}
            onCompile={onRun}
            working={busy}
            disabled={busy}
          />
        )}
      </div>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted-foreground">
        {label}
      </span>
      {children}
    </label>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
  allLabel = "All",
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  allLabel?: string;
}) {
  const opts = options.includes(value) ? options : [value, ...options];
  return (
    <label className="inline-flex items-center gap-1.5 rounded-md border border-glass-border bg-glass-strong px-2.5 py-1.5 shadow-soft backdrop-blur">
      <span className="text-xs text-muted-foreground">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bg-transparent text-xs font-medium text-foreground outline-none"
      >
        {opts.map((o) => (
          <option key={o} value={o}>
            {o === "ALL" ? allLabel : o}
          </option>
        ))}
      </select>
    </label>
  );
}
