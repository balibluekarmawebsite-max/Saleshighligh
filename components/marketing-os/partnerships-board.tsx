"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  FileText,
  Handshake,
  Link2,
  Paperclip,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";

import { listMarketingTeamAction } from "@/app/marketing-os/projects/actions";
import {
  addPartnershipAttachment,
  createPartnershipAction,
  deletePartnershipAction,
  deletePartnershipAttachmentAction,
  listPartnershipsAction,
  updatePartnershipAction,
} from "@/app/marketing-os/partnerships/actions";
import { todayYmd } from "@/lib/marketing-os/calendar";
import {
  PARTNERSHIP_STATUS_META,
  PARTNERSHIP_TYPE_META,
  buildPartnershipView,
  partnershipStatusMeta,
  partnershipTypeMeta,
  unitsLabel,
  validityBadge,
  type PartnershipAttachmentRow,
  type PartnershipDraft,
  type PartnershipFilters,
  type PartnershipRow,
  type PartnershipStatus,
  type PartnershipType,
} from "@/lib/marketing-os/partnerships";
import { PROJECT_UNITS, type MarketingTeamMember } from "@/lib/marketing-os/projects";
import { cn } from "@/lib/utils";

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
function fmtDate(ymd: string | null): string {
  if (!ymd) return "—";
  const [y, m, d] = ymd.split("-");
  return `${Number(d)} ${MON[Number(m) - 1] ?? m} ${y}`;
}

type Editor = {
  id: string | null;
  partnerName: string;
  title: string;
  type: PartnershipType;
  status: PartnershipStatus;
  units: string[];
  assigneeIds: string[];
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  link: string;
  description: string;
  validFrom: string;
  validUntil: string;
};

function emptyEditor(): Editor {
  return {
    id: null,
    partnerName: "",
    title: "",
    type: "INFLUENCER",
    status: "ACTIVE",
    units: [],
    assigneeIds: [],
    contactName: "",
    contactEmail: "",
    contactPhone: "",
    link: "",
    description: "",
    validFrom: "",
    validUntil: "",
  };
}

const FILTERS0: PartnershipFilters = {
  type: "ALL",
  unit: "ALL",
  status: "ALL",
  assignee: "ALL",
  q: "",
};

export function PartnershipsBoard() {
  const [rows, setRows] = useState<PartnershipRow[]>([]);
  const [team, setTeam] = useState<MarketingTeamMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState<PartnershipFilters>(FILTERS0);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [delBusy, setDelBusy] = useState(false);

  const loadGen = useRef(0);
  const today = todayYmd();

  const load = useCallback(async () => {
    const gen = ++loadGen.current;
    const r = await listPartnershipsAction();
    if (gen !== loadGen.current) return;
    setRows(r.ok ? (r.partnerships ?? []) : []);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    void listMarketingTeamAction().then((r) => {
      if (r.ok && r.team) setTeam(r.team);
    });
  }, []);

  const view = buildPartnershipView(rows, today, filters);

  function openAdd() {
    setMsg(null);
    setEditor(emptyEditor());
  }
  function openEdit(p: PartnershipRow) {
    setMsg(null);
    setEditor({
      id: p.id,
      partnerName: p.partnerName,
      title: p.title,
      type: p.type,
      status: p.status,
      units: p.units,
      assigneeIds: p.assigneeIds,
      contactName: p.contactName ?? "",
      contactEmail: p.contactEmail ?? "",
      contactPhone: p.contactPhone ?? "",
      link: p.link ?? "",
      description: p.description ?? "",
      validFrom: p.validFrom ?? "",
      validUntil: p.validUntil ?? "",
    });
  }

  function saveEditor() {
    if (!editor) return;
    setSaving(true);
    setMsg(null);
    void (async () => {
      try {
        const draft: PartnershipDraft = {
          partnerName: editor.partnerName.trim(),
          title: editor.title.trim(),
          type: editor.type,
          status: editor.status,
          units: editor.units,
          assigneeIds: editor.assigneeIds,
          contactName: editor.contactName.trim() || null,
          contactEmail: editor.contactEmail.trim() || null,
          contactPhone: editor.contactPhone.trim() || null,
          link: editor.link.trim() || null,
          description: editor.description.trim() || null,
          validFrom: editor.validFrom || null,
          validUntil: editor.validUntil || null,
        };
        const r = editor.id
          ? await updatePartnershipAction({ id: editor.id, ...draft })
          : await createPartnershipAction(draft);
        if (r.ok) {
          await load();
          // Keep the modal open on a fresh create so the agreement/files can be
          // attached right away (they need the saved id).
          if (editor.id) setEditor(null);
          else if (r.id)
            setEditor((e) => (e ? { ...e, id: r.id ?? null } : e));
          setMsg({
            ok: true,
            text: editor.id ? "Saved." : "Added — now attach the agreement.",
          });
        } else {
          setMsg({ ok: false, text: r.message ?? "Could not save." });
        }
      } finally {
        setSaving(false);
      }
    })();
  }

  async function confirmDelete() {
    if (!confirmDel) return;
    setDelBusy(true);
    const r = await deletePartnershipAction(confirmDel.id);
    setDelBusy(false);
    if (r.ok) {
      setConfirmDel(null);
      setEditor(null);
      await load();
      setMsg({ ok: true, text: "Partnership deleted." });
    } else {
      setMsg({ ok: false, text: r.message ?? "Could not delete." });
    }
  }

  const liveRow =
    editor?.id != null ? (rows.find((p) => p.id === editor.id) ?? null) : null;

  const activeFilters =
    filters.type !== "ALL" ||
    filters.unit !== "ALL" ||
    filters.status !== "ALL" ||
    filters.assignee !== "ALL" ||
    filters.q.trim() !== "";

  return (
    <div className="space-y-4">
      {/* Summary chips */}
      <div className="flex flex-wrap items-center gap-2">
        <Stat label="partnerships" value={view.counts.total} />
        <Stat label="active" value={view.counts.active} tone="good" />
        {view.counts.expiring > 0 && (
          <Stat label="expiring" value={view.counts.expiring} tone="warn" />
        )}
        {view.counts.expired > 0 && (
          <Stat label="expired" value={view.counts.expired} tone="bad" />
        )}
        {view.counts.missingAgreement > 0 && (
          <Stat
            label="no agreement"
            value={view.counts.missingAgreement}
            tone="warn"
          />
        )}
        {msg && (
          <span
            className={cn(
              "ml-auto text-xs font-medium",
              msg.ok ? "text-variance-positive" : "text-variance-negative",
            )}
          >
            {msg.text}
          </span>
        )}
      </div>

      {/* Renewal alert strip */}
      {view.alerts.length > 0 && (
        <AlertStrip alerts={view.alerts} today={today} onOpen={openEdit} />
      )}

      {/* Toolbar: filters + add */}
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={filters.q}
            onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
            placeholder="Search partner, title…"
            className="w-52 rounded-md border border-glass-border bg-card py-1.5 pl-7 pr-2 text-xs text-foreground placeholder:text-muted-foreground focus:border-brand-teal focus:outline-none"
          />
        </label>
        <FilterSelect
          value={filters.type}
          onChange={(v) => setFilters((f) => ({ ...f, type: v }))}
          allLabel="All types"
          options={PARTNERSHIP_TYPE_META.map((m) => ({
            value: m.value,
            label: m.label,
          }))}
        />
        <FilterSelect
          value={filters.status}
          onChange={(v) => setFilters((f) => ({ ...f, status: v }))}
          allLabel="Any status"
          options={PARTNERSHIP_STATUS_META.map((m) => ({
            value: m.value,
            label: m.label,
          }))}
        />
        {view.units.length > 0 && (
          <FilterSelect
            value={filters.unit}
            onChange={(v) => setFilters((f) => ({ ...f, unit: v }))}
            allLabel="All units"
            options={view.units.map((u) => ({ value: u, label: u }))}
          />
        )}
        {view.assignees.length > 0 && (
          <FilterSelect
            value={filters.assignee}
            onChange={(v) => setFilters((f) => ({ ...f, assignee: v }))}
            allLabel="Anyone"
            options={view.assignees.map((a) => ({ value: a, label: a }))}
          />
        )}
        {activeFilters && (
          <button
            type="button"
            onClick={() => setFilters(FILTERS0)}
            className="text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            Clear
          </button>
        )}
        <button
          type="button"
          onClick={openAdd}
          className="ml-auto inline-flex items-center gap-1.5 rounded-md bg-brand-gold px-2.5 py-1.5 text-xs font-medium text-brand-teal hover:bg-brand-gold/90"
        >
          <Plus className="h-3.5 w-3.5" /> Add partnership
        </button>
      </div>

      {/* List */}
      {loading ? (
        <div className="rounded-card border border-glass-border bg-glass-strong p-10 text-center text-sm text-muted-foreground shadow-soft backdrop-blur">
          Loading…
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-card border border-dashed border-glass-border bg-glass-strong p-10 text-center text-sm text-muted-foreground shadow-soft backdrop-blur">
          No partnerships yet. Add the first one — a partner, what it&rsquo;s
          for, the units it serves and its validity.
        </div>
      ) : view.items.length === 0 ? (
        <div className="rounded-card border border-dashed border-glass-border bg-glass-strong p-10 text-center text-sm text-muted-foreground shadow-soft backdrop-blur">
          No partnerships match these filters.
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {view.items.map((p) => (
            <PartnershipCard
              key={p.id}
              p={p}
              today={today}
              onClick={() => openEdit(p)}
            />
          ))}
        </div>
      )}

      {editor && (
        <PartnershipEditor
          editor={editor}
          setEditor={setEditor}
          onSave={saveEditor}
          onDelete={(id, name) => setConfirmDel({ id, name })}
          saving={saving}
          msg={msg}
          team={team}
          today={today}
          agreement={liveRow?.agreement ?? null}
          files={liveRow?.files ?? []}
          onAttachmentsChanged={load}
        />
      )}

      {confirmDel && (
        <ConfirmDelete
          name={confirmDel.name}
          busy={delBusy}
          onConfirm={confirmDelete}
          onClose={() => setConfirmDel(null)}
        />
      )}
    </div>
  );
}

// ── Summary chip ──────────────────────────────────────────────────────────────

function Stat({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: number;
  tone?: "default" | "good" | "warn" | "bad";
}) {
  const toneCls =
    tone === "good"
      ? "text-variance-positive"
      : tone === "warn"
        ? "text-[hsl(var(--gold-ink))]"
        : tone === "bad"
          ? "text-variance-negative"
          : "text-foreground";
  return (
    <span className="inline-flex items-center gap-1.5 rounded-card border border-glass-border bg-glass-strong px-3 py-1.5 text-sm shadow-soft backdrop-blur">
      <span className={cn("font-semibold tabular-nums", toneCls)}>{value}</span>
      <span className="text-muted-foreground">{label}</span>
    </span>
  );
}

function FilterSelect({
  value,
  onChange,
  allLabel,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  allLabel: string;
  options: { value: string; label: string }[];
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-md border border-glass-border bg-card px-2 py-1.5 text-xs text-foreground focus:border-brand-teal focus:outline-none"
    >
      <option value="ALL">{allLabel}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

// ── Alert strip ─────────────────────────────────────────────────────────────

function AlertStrip({
  alerts,
  today,
  onOpen,
}: {
  alerts: PartnershipRow[];
  today: string;
  onOpen: (p: PartnershipRow) => void;
}) {
  return (
    <div className="rounded-card border border-[hsl(var(--brand-gold))]/40 bg-[hsl(var(--brand-gold))]/10 p-3 shadow-soft">
      <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[hsl(var(--gold-ink))]">
        <AlertTriangle className="h-3.5 w-3.5" />
        {alerts.length} partnership{alerts.length > 1 ? "s" : ""} need
        {alerts.length > 1 ? "" : "s"} attention
      </p>
      <div className="flex flex-wrap gap-1.5">
        {alerts.map((p) => {
          const b = validityBadge(p, today);
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onOpen(p)}
              className="inline-flex items-center gap-1.5 rounded-md border border-glass-border bg-card/70 px-2 py-1 text-[11px] text-foreground transition-colors hover:border-brand-teal"
            >
              <span className="font-medium">{p.partnerName}</span>
              <span className={cn("rounded px-1.5 py-0.5 font-medium", b.chip)}>
                {b.key === "expired"
                  ? `Expired ${fmtDate(p.validUntil)}`
                  : b.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ── Card ──────────────────────────────────────────────────────────────────────

function PartnershipCard({
  p,
  today,
  onClick,
}: {
  p: PartnershipRow;
  today: string;
  onClick: () => void;
}) {
  const type = partnershipTypeMeta(p.type);
  const status = partnershipStatusMeta(p.status);
  const validity = validityBadge(p, today);
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex flex-col gap-2.5 rounded-card border border-glass-border bg-glass-strong p-4 text-left shadow-soft backdrop-blur transition-colors hover:border-brand-teal/50"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">
            {p.partnerName}
          </p>
          <p className="truncate text-xs text-muted-foreground">{p.title}</p>
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium",
            type.chip,
          )}
        >
          {type.label}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-[10px] font-medium",
            status.chip,
          )}
        >
          {status.label}
        </span>
        <span
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium",
            validity.chip,
          )}
        >
          <CalendarClock className="h-3 w-3" />
          {validity.label}
        </span>
        {p.agreement ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-brand-teal/10 px-2 py-0.5 text-[10px] font-medium text-brand-teal">
            <ShieldCheck className="h-3 w-3" /> Agreement
          </span>
        ) : (
          p.status !== "DRAFT" &&
          p.status !== "ENDED" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              No agreement
            </span>
          )
        )}
      </div>

      <div className="grid gap-1 text-[11px] text-muted-foreground">
        <Row label="Validity">
          {p.validFrom || p.validUntil
            ? `${fmtDate(p.validFrom)} → ${fmtDate(p.validUntil)}`
            : "—"}
        </Row>
        <Row label="Units">{unitsLabel(p)}</Row>
        <Row label="By">{p.assignees.length ? p.assignees.join(", ") : "—"}</Row>
        {p.files.length > 0 && (
          <Row label="Files">
            {p.files.length} file{p.files.length > 1 ? "s" : ""}
          </Row>
        )}
      </div>
    </button>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-2">
      <span className="w-14 shrink-0 font-medium text-muted-foreground/70">
        {label}
      </span>
      <span className="min-w-0 flex-1 truncate text-foreground">
        {children}
      </span>
    </div>
  );
}

// ── Editor modal ─────────────────────────────────────────────────────────────

const inputClass =
  "rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-brand-teal focus:outline-none";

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

function PartnershipEditor({
  editor,
  setEditor,
  onSave,
  onDelete,
  saving,
  msg,
  team,
  today,
  agreement,
  files,
  onAttachmentsChanged,
}: {
  editor: Editor;
  setEditor: (e: Editor | null) => void;
  onSave: () => void;
  onDelete: (id: string, name: string) => void;
  saving: boolean;
  msg: { ok: boolean; text: string } | null;
  team: MarketingTeamMember[];
  today: string;
  agreement: PartnershipAttachmentRow | null;
  files: PartnershipAttachmentRow[];
  onAttachmentsChanged: () => void | Promise<void>;
}) {
  const set = (patch: Partial<Editor>) => setEditor({ ...editor, ...patch });
  const validity = validityBadge(
    { validFrom: editor.validFrom || null, validUntil: editor.validUntil || null },
    today,
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={() => !saving && setEditor(null)}
    >
      <div
        className="max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-card border border-border bg-card p-5 shadow-soft"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Handshake className="h-4 w-4 text-brand-teal" />
            {editor.id ? "Edit partnership" : "New partnership"}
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
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Partner name">
              <input
                value={editor.partnerName}
                onChange={(e) => set({ partnerName: e.target.value })}
                placeholder="e.g. @baligram / Bali Tatler / Mews"
                autoFocus
                className={inputClass}
              />
            </Field>
            <Field label="Partnership title">
              <input
                value={editor.title}
                onChange={(e) => set({ title: e.target.value })}
                placeholder="e.g. NYE Gala media partner"
                className={inputClass}
              />
            </Field>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <select
                value={editor.type}
                onChange={(e) =>
                  set({ type: e.target.value as PartnershipType })
                }
                className={inputClass}
              >
                {PARTNERSHIP_TYPE_META.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Status">
              <select
                value={editor.status}
                onChange={(e) =>
                  set({ status: e.target.value as PartnershipStatus })
                }
                className={inputClass}
              >
                {PARTNERSHIP_STATUS_META.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>

          <Field label="Assigned units">
            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 rounded-md border border-glass-border p-2 sm:grid-cols-3">
              {[
                ...PROJECT_UNITS,
                ...editor.units.filter(
                  (u) => !(PROJECT_UNITS as readonly string[]).includes(u),
                ),
              ].map((u) => (
                <label
                  key={u}
                  className="flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-accent/40"
                >
                  <input
                    type="checkbox"
                    checked={editor.units.includes(u)}
                    onChange={(e) =>
                      set({
                        units: e.target.checked
                          ? [...editor.units, u]
                          : editor.units.filter((x) => x !== u),
                      })
                    }
                    className="h-3.5 w-3.5 accent-brand-teal"
                  />
                  <span className="truncate text-foreground">{u}</span>
                </label>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Pick every unit this partnership serves — a partner can cover
              several.
            </p>
          </Field>

          <Field label="Partnership by (our team)">
            {team.length === 0 ? (
              <p className="rounded-md border border-dashed border-glass-border px-3 py-2 text-xs text-muted-foreground">
                No team members yet. Add people under Admin → Users (give them
                Marketing Project Board access) and they&apos;ll appear here.
              </p>
            ) : (
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-md border border-glass-border p-2">
                {team.map((m) => (
                  <label
                    key={m.id}
                    className="flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-accent/40"
                  >
                    <input
                      type="checkbox"
                      checked={editor.assigneeIds.includes(m.id)}
                      onChange={(e) =>
                        set({
                          assigneeIds: e.target.checked
                            ? [...editor.assigneeIds, m.id]
                            : editor.assigneeIds.filter((x) => x !== m.id),
                        })
                      }
                      className="h-3.5 w-3.5 accent-brand-teal"
                    />
                    <span className="text-foreground">{m.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {m.email}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </Field>

          {/* Validity */}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Valid from">
              <input
                type="date"
                value={editor.validFrom}
                onChange={(e) => {
                  const validFrom = e.target.value;
                  set({
                    validFrom,
                    validUntil:
                      editor.validUntil && validFrom && editor.validUntil < validFrom
                        ? ""
                        : editor.validUntil,
                  });
                }}
                className={inputClass}
              />
            </Field>
            <Field label="Valid until">
              <input
                type="date"
                value={editor.validUntil}
                min={editor.validFrom || undefined}
                onChange={(e) => set({ validUntil: e.target.value })}
                className={inputClass}
              />
            </Field>
          </div>
          <div className="flex items-center gap-2 text-[11px]">
            <span className="text-muted-foreground">Validity:</span>
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium",
                validity.chip,
              )}
            >
              <CalendarClock className="h-3 w-3" />
              {validity.label}
            </span>
            <span className="text-muted-foreground">
              Leave the end date blank for an open-ended partnership.
            </span>
          </div>

          {/* Partner contact */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <Field label="Contact name">
              <input
                value={editor.contactName}
                onChange={(e) => set({ contactName: e.target.value })}
                placeholder="Person"
                className={inputClass}
              />
            </Field>
            <Field label="Contact email">
              <input
                type="email"
                value={editor.contactEmail}
                onChange={(e) => set({ contactEmail: e.target.value })}
                placeholder="name@partner.com"
                className={inputClass}
              />
            </Field>
            <Field label="Contact phone">
              <input
                value={editor.contactPhone}
                onChange={(e) => set({ contactPhone: e.target.value })}
                placeholder="+62…"
                className={inputClass}
              />
            </Field>
          </div>

          <Field label="Link (website / social)">
            <input
              value={editor.link}
              onChange={(e) => set({ link: e.target.value })}
              placeholder="https://…"
              className={inputClass}
            />
          </Field>

          <Field label="Description / benefits (optional)">
            <textarea
              value={editor.description}
              onChange={(e) => set({ description: e.target.value })}
              rows={3}
              placeholder="What we give and get — deliverables, barter terms, coverage…"
              className={inputClass}
            />
          </Field>

          {/* Attachments */}
          {editor.id ? (
            <PartnershipAttachments
              partnershipId={editor.id}
              agreement={agreement}
              files={files}
              onChanged={onAttachmentsChanged}
            />
          ) : (
            <p className="rounded-md border border-dashed border-border px-3 py-2 text-[11px] text-muted-foreground">
              Save the partnership first to upload its agreement and supporting
              files.
            </p>
          )}

          {msg && !msg.ok && (
            <p className="text-xs text-variance-negative">{msg.text}</p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSave}
            disabled={saving || !editor.partnerName.trim()}
            className="rounded-md bg-brand-gold px-4 py-2 text-sm font-medium text-brand-teal hover:bg-brand-gold/90 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save"}
          </button>
          {editor.id && (
            <button
              type="button"
              onClick={() => onDelete(editor.id!, editor.partnerName)}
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
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Attachments (agreement + supporting files) ───────────────────────────────

const ACCEPT =
  "image/*,application/pdf,.xlsx,.xls,.doc,.docx,.ppt,.pptx,.csv,.txt";

function PartnershipAttachments({
  partnershipId,
  agreement,
  files,
  onChanged,
}: {
  partnershipId: string;
  agreement: PartnershipAttachmentRow | null;
  files: PartnershipAttachmentRow[];
  onChanged: () => void | Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const addFile = useCallback(
    (file: File | undefined, isAgreement: boolean) => {
      if (!file) return;
      setBusy(true);
      setErr(null);
      void (async () => {
        try {
          const fd = new FormData();
          fd.set("partnershipId", partnershipId);
          fd.set("kind", "FILE");
          fd.set("isAgreement", String(isAgreement));
          fd.set("file", file);
          const r = await addPartnershipAttachment(fd);
          if (!r.ok) setErr(r.message ?? "Could not add the file.");
          else await onChanged();
        } finally {
          setBusy(false);
        }
      })();
    },
    [partnershipId, onChanged],
  );

  const addLink = useCallback(
    (url: string, name: string, isAgreement: boolean) => {
      setBusy(true);
      setErr(null);
      void (async () => {
        try {
          const fd = new FormData();
          fd.set("partnershipId", partnershipId);
          fd.set("kind", "LINK");
          fd.set("isAgreement", String(isAgreement));
          fd.set("url", url);
          fd.set("name", name);
          const r = await addPartnershipAttachment(fd);
          if (!r.ok) setErr(r.message ?? "Could not add the link.");
          else await onChanged();
        } finally {
          setBusy(false);
        }
      })();
    },
    [partnershipId, onChanged],
  );

  const remove = useCallback(
    (id: string) => {
      setBusy(true);
      setErr(null);
      void (async () => {
        try {
          await deletePartnershipAttachmentAction(id);
          await onChanged();
        } finally {
          setBusy(false);
        }
      })();
    },
    [onChanged],
  );

  return (
    <div className="space-y-3 rounded-md border border-border p-3">
      {/* Agreement slot */}
      <div>
        <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <ShieldCheck className="h-3.5 w-3.5 text-brand-teal" /> Signed
          agreement / MOU
        </p>
        {agreement ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <AttachmentChip a={agreement} onDelete={() => remove(agreement.id)} busy={busy} />
            <span className="text-[11px] text-muted-foreground">
              Uploading a new one replaces this.
            </span>
          </div>
        ) : (
          <p className="mb-1.5 text-[11px] text-muted-foreground">
            No agreement on file yet.
          </p>
        )}
        <div className="mt-1.5">
          <Adder busy={busy} onFile={(f) => addFile(f, true)} onLink={(u, n) => addLink(u, n, true)} label="agreement" />
        </div>
      </div>

      {/* Supporting files */}
      <div className="border-t border-border pt-3">
        <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Paperclip className="h-3.5 w-3.5 text-muted-foreground" /> Supporting
          files{" "}
          {files.length > 0 && (
            <span className="font-normal text-muted-foreground">
              ({files.length})
            </span>
          )}
        </p>
        {files.length > 0 && (
          <div className="mb-1.5 flex flex-wrap gap-1.5">
            {files.map((a) => (
              <AttachmentChip
                key={a.id}
                a={a}
                onDelete={() => remove(a.id)}
                busy={busy}
              />
            ))}
          </div>
        )}
        <Adder busy={busy} onFile={(f) => addFile(f, false)} onLink={(u, n) => addLink(u, n, false)} label="file" />
      </div>

      <p className="text-[10px] text-muted-foreground">
        PDF, Excel, Word, CSV, images or a link (max 20 MB).
      </p>
      {err && <p className="text-[11px] text-variance-negative">{err}</p>}
    </div>
  );
}

function AttachmentChip({
  a,
  onDelete,
  busy,
}: {
  a: PartnershipAttachmentRow;
  onDelete: () => void;
  busy: boolean;
}) {
  const Icon = a.kind === "LINK" ? Link2 : FileText;
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-background/50 px-2 py-1 text-[11px]">
      <Icon className="h-3 w-3 shrink-0 text-muted-foreground" />
      <a
        href={a.url}
        target="_blank"
        rel="noreferrer"
        className="max-w-[200px] truncate text-brand-teal hover:underline"
      >
        {a.name}
      </a>
      <button
        type="button"
        onClick={onDelete}
        disabled={busy}
        className="text-variance-negative hover:opacity-80 disabled:opacity-50"
        aria-label="Remove"
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}

function Adder({
  busy,
  onFile,
  onLink,
  label,
}: {
  busy: boolean;
  onFile: (f: File | undefined) => void;
  onLink: (url: string, name: string) => void;
  label: string;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [linkMode, setLinkMode] = useState(false);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const btn =
    "inline-flex items-center gap-1 rounded-md border border-border px-1.5 py-0.5 text-[11px] text-muted-foreground hover:text-foreground disabled:opacity-50";
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <input
        ref={fileRef}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          onFile(e.target.files?.[0]);
          if (fileRef.current) fileRef.current.value = "";
        }}
      />
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={busy}
        className={btn}
      >
        <Paperclip className="h-3 w-3" /> Upload {label}
      </button>
      <button
        type="button"
        onClick={() => setLinkMode((v) => !v)}
        disabled={busy}
        className={btn}
      >
        <Link2 className="h-3 w-3" /> Link
      </button>
      {linkMode && (
        <span className="flex items-center gap-1">
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://…"
            className="w-40 rounded-md border border-border bg-card px-1.5 py-0.5 text-[11px] text-foreground placeholder:text-muted-foreground focus:border-brand-teal focus:outline-none"
          />
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Label"
            className="w-24 rounded-md border border-border bg-card px-1.5 py-0.5 text-[11px] text-foreground placeholder:text-muted-foreground focus:border-brand-teal focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              if (/^https?:\/\/.+/i.test(url)) {
                onLink(url, name);
                setUrl("");
                setName("");
                setLinkMode(false);
              }
            }}
            className="rounded-md border border-brand-teal px-1.5 py-0.5 text-[11px] font-medium text-brand-teal hover:bg-brand-teal/10"
          >
            Add
          </button>
        </span>
      )}
    </div>
  );
}

// ── Delete confirm ────────────────────────────────────────────────────────────

function ConfirmDelete({
  name,
  busy,
  onConfirm,
  onClose,
}: {
  name: string;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-card border border-glass-border bg-background p-5 shadow-soft">
        <div className="mb-2 flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-variance-negative/10 text-variance-negative">
            <Trash2 className="h-4 w-4" />
          </span>
          <h3 className="text-lg font-semibold text-foreground">
            Delete partnership?
          </h3>
        </div>
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{name}</span> and its
          uploaded files will be permanently deleted. This cannot be undone.
        </p>
        <div className="mt-4 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-md px-3 py-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className="rounded-md bg-variance-negative px-4 py-1.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
          >
            {busy ? "Deleting…" : "Delete forever"}
          </button>
        </div>
      </div>
    </div>
  );
}
