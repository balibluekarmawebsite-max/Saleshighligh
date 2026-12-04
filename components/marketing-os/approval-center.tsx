"use client";

import { useMemo, useState } from "react";
import {
  Check,
  Lock,
  MessageSquare,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";

import {
  APPROVAL_STATUSES,
  APPROVAL_TYPES,
  countsByStatus,
  filterApprovals,
  isActionable,
  sortApprovals,
  statusMeta,
  typeMeta,
  type ApprovalDraft,
  type ApprovalRow,
  type Decision,
} from "@/lib/marketing-os/approvals";
import { parseBudgetAmount } from "@/lib/marketing-os/budget";
import { formatIDRCompact } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  createApprovalAction,
  decideApprovalAction,
  deleteApprovalAction,
  resubmitApprovalAction,
} from "@/app/marketing-os/approvals/actions";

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
  const [, m, d] = iso.slice(0, 10).split("-");
  return `${d} ${MON[Number(m) - 1] ?? m}`;
}

interface Form {
  title: string;
  type: string;
  unit: string;
  amount: string;
  dueDate: string;
  link: string;
  note: string;
}
function emptyForm(): Form {
  return {
    title: "",
    type: "Creative",
    unit: "",
    amount: "",
    dueDate: "",
    link: "",
    note: "",
  };
}

export function ApprovalCenter({
  initial,
}: {
  initial: { items: ApprovalRow[]; canDecide: boolean };
}) {
  const [items, setItems] = useState<ApprovalRow[]>(initial.items);
  const canDecide = initial.canDecide;
  const [filters, setFilters] = useState({ status: "ALL", type: "ALL" });
  const [newOpen, setNewOpen] = useState(false);
  const [form, setForm] = useState<Form>(emptyForm());
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const counts = useMemo(() => countsByStatus(items), [items]);
  const rows = useMemo(
    () => sortApprovals(filterApprovals(items, filters)),
    [items, filters],
  );

  async function submit() {
    if (!form.title.trim()) {
      setMsg({ ok: false, text: "A title is required." });
      return;
    }
    setBusy("new");
    const draft: ApprovalDraft = {
      title: form.title,
      type: form.type,
      unit: form.unit || null,
      amount: parseBudgetAmount(form.amount),
      dueDate: form.dueDate || null,
      link: form.link || null,
      note: form.note || null,
    };
    const r = await createApprovalAction(draft);
    if (r.ok && r.items) {
      setItems(r.items);
      setNewOpen(false);
      setForm(emptyForm());
      setMsg({ ok: true, text: "Request submitted." });
    } else {
      setMsg({ ok: false, text: r.error ?? "Could not submit." });
    }
    setBusy(null);
  }

  async function decide(id: string, decision: Decision) {
    if (
      (decision === "changes" || decision === "reject") &&
      !notes[id]?.trim()
    ) {
      setMsg({
        ok: false,
        text: "Add a note so the owner knows what to change.",
      });
      return;
    }
    setBusy(id);
    const r = await decideApprovalAction({
      id,
      decision,
      note: notes[id] ?? null,
    });
    if (r.ok && r.items) {
      setItems(r.items);
      setNotes((n) => ({ ...n, [id]: "" }));
      setMsg({ ok: true, text: "Decision recorded." });
    } else {
      setMsg({ ok: false, text: r.error ?? "Could not record the decision." });
    }
    setBusy(null);
  }

  async function resubmit(id: string) {
    setBusy(id);
    const r = await resubmitApprovalAction(id);
    if (r.ok && r.items) setItems(r.items);
    else setMsg({ ok: false, text: r.error ?? "Could not resubmit." });
    setBusy(null);
  }

  async function remove(id: string) {
    setBusy(id);
    const r = await deleteApprovalAction(id);
    if (r.ok && r.items) setItems(r.items);
    else setMsg({ ok: false, text: r.error ?? "Could not delete." });
    setBusy(null);
  }

  return (
    <div className="space-y-5">
      {/* Count chips + new */}
      <section className="flex flex-wrap items-center gap-2">
        {APPROVAL_STATUSES.map((s) => (
          <span
            key={s.key}
            className="inline-flex items-center gap-1.5 rounded-card border border-glass-border bg-glass-strong px-3 py-1.5 text-sm shadow-soft backdrop-blur"
          >
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] font-medium",
                s.chip,
              )}
            >
              {s.label}
            </span>
            <span className="font-semibold tabular-nums text-foreground">
              {counts[s.key]}
            </span>
          </span>
        ))}
        <span className="ml-auto">
          <button
            type="button"
            onClick={() => setNewOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md bg-brand-teal px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90"
          >
            <Plus className="h-3.5 w-3.5" /> New request
          </button>
        </span>
      </section>

      {/* Filters */}
      <section className="flex flex-wrap items-center gap-2 text-sm">
        <Select
          label="Status"
          value={filters.status}
          onChange={(status) => setFilters((f) => ({ ...f, status }))}
          options={["ALL", ...APPROVAL_STATUSES.map((s) => s.key)]}
          render={(v) => (v === "ALL" ? "All statuses" : statusMeta(v).label)}
        />
        <Select
          label="Type"
          value={filters.type}
          onChange={(type) => setFilters((f) => ({ ...f, type }))}
          options={["ALL", ...APPROVAL_TYPES.map((t) => t.key)]}
          render={(v) => (v === "ALL" ? "All types" : v)}
        />
        {!canDecide && (
          <span className="ml-auto inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Lock className="h-3.5 w-3.5" /> Only admins can approve
          </span>
        )}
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

      {/* Queue */}
      {rows.length === 0 ? (
        <div className="rounded-card border border-dashed border-glass-border bg-glass-strong p-10 text-center shadow-soft backdrop-blur">
          <p className="text-sm font-semibold text-foreground">
            Nothing to show
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
            Submit a request and it joins the queue for an admin to approve,
            request changes, or reject.
          </p>
        </div>
      ) : (
        <div className="rounded-card border border-glass-border bg-glass-strong shadow-soft backdrop-blur">
          <p className="border-b border-glass-border px-5 py-3 text-sm font-semibold text-foreground">
            Approval queue{" "}
            <span className="text-muted-foreground">({rows.length})</span>
          </p>
          <ul className="divide-glass-border/60 divide-y">
            {rows.map((r) => (
              <ApprovalRowItem
                key={r.id}
                r={r}
                canDecide={canDecide}
                busy={busy === r.id}
                note={notes[r.id] ?? ""}
                onNote={(v) => setNotes((n) => ({ ...n, [r.id]: v }))}
                onDecide={(d) => decide(r.id, d)}
                onResubmit={() => resubmit(r.id)}
                onDelete={() => remove(r.id)}
              />
            ))}
          </ul>
        </div>
      )}

      {newOpen && (
        <NewRequestModal
          form={form}
          busy={busy === "new"}
          onChange={setForm}
          onClose={() => setNewOpen(false)}
          onSubmit={submit}
        />
      )}
    </div>
  );
}

function ApprovalRowItem({
  r,
  canDecide,
  busy,
  note,
  onNote,
  onDecide,
  onResubmit,
  onDelete,
}: {
  r: ApprovalRow;
  canDecide: boolean;
  busy: boolean;
  note: string;
  onNote: (v: string) => void;
  onDecide: (d: Decision) => void;
  onResubmit: () => void;
  onDelete: () => void;
}) {
  const tMeta = typeMeta(r.type);
  const sMeta = statusMeta(r.status);
  const actionable = isActionable(r.status);
  return (
    <li className="px-5 py-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
            {r.title}
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] font-medium",
                tMeta.chip,
              )}
            >
              {tMeta.label}
            </span>
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {r.submittedBy} · submitted {fmtDate(r.createdAt)}
            {r.unit ? ` · ${r.unit}` : ""}
            {r.dueDate ? ` · due ${fmtDate(r.dueDate)}` : ""}
          </p>
          {(r.amount !== null || r.note) && (
            <p className="mt-1 text-xs text-muted-foreground">
              {r.amount !== null && (
                <span className="font-medium text-foreground">
                  {formatIDRCompact(r.amount)}
                </span>
              )}
              {r.amount !== null && r.note ? " · " : ""}
              {r.note && <span className="italic">“{r.note}”</span>}
            </p>
          )}
          {r.link && (
            <a
              href={r.link}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-block text-xs font-medium text-brand-teal hover:underline"
            >
              View asset →
            </a>
          )}
        </div>
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
            sMeta.chip,
          )}
        >
          {sMeta.label}
        </span>
      </div>

      {/* Decision record (audit) */}
      {r.decidedBy && (
        <p className="mt-2 flex items-start gap-1.5 rounded-md bg-secondary/40 px-2.5 py-1.5 text-xs text-muted-foreground">
          <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {sMeta.label} by{" "}
            <span className="font-medium text-foreground">{r.decidedBy}</span>
            {r.decidedAt ? ` · ${fmtDate(r.decidedAt)}` : ""}
            {r.decisionNote ? ` — “${r.decisionNote}”` : ""}
          </span>
        </p>
      )}

      {/* Admin decision controls */}
      {canDecide && actionable && (
        <div className="mt-2.5 space-y-2 rounded-md border border-glass-border bg-background/50 p-2.5">
          <textarea
            value={note}
            onChange={(e) => onNote(e.target.value)}
            rows={1}
            placeholder="Decision note (required to request changes or reject)…"
            className="w-full rounded-md border border-glass-border bg-card px-2.5 py-1.5 text-sm outline-none focus:border-brand-teal"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onDecide("approve")}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-md bg-variance-positive/90 px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Check className="h-3.5 w-3.5" /> Approve
            </button>
            <button
              type="button"
              onClick={() => onDecide("changes")}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-md border border-[hsl(var(--brand-gold))]/40 bg-[hsl(var(--brand-gold))]/10 px-3 py-1.5 text-xs font-semibold text-[hsl(var(--gold-ink))] transition-colors hover:bg-[hsl(var(--brand-gold))]/20 disabled:opacity-50"
            >
              Request changes
            </button>
            <button
              type="button"
              onClick={() => onDecide("reject")}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-md border border-variance-negative/40 bg-variance-negative/10 px-3 py-1.5 text-xs font-semibold text-variance-negative transition-colors hover:bg-variance-negative/20 disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" /> Reject
            </button>
            <button
              type="button"
              onClick={onDelete}
              disabled={busy}
              aria-label="Delete request"
              className="ml-auto text-muted-foreground transition-colors hover:text-variance-negative disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Resubmit after changes / rejection */}
      {(r.status === "CHANGES_REQUESTED" || r.status === "REJECTED") && (
        <button
          type="button"
          onClick={onResubmit}
          disabled={busy}
          className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-brand-teal hover:underline disabled:opacity-50"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Resubmit for approval
        </button>
      )}

      {/* Non-admin awaiting note */}
      {!canDecide && actionable && (
        <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          <Lock className="h-3.5 w-3.5" /> Awaiting an admin decision
        </p>
      )}
    </li>
  );
}

function NewRequestModal({
  form,
  busy,
  onChange,
  onClose,
  onSubmit,
}: {
  form: Form;
  busy: boolean;
  onChange: (f: Form) => void;
  onClose: () => void;
  onSubmit: () => void;
}) {
  const set = (patch: Partial<Form>) => onChange({ ...form, ...patch });
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4 backdrop-blur-sm">
      <div className="my-10 w-full max-w-lg rounded-card border border-glass-border bg-background p-5 shadow-soft">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-lg font-semibold text-foreground">
            Submit for approval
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
              value={form.title}
              onChange={(e) => set({ title: e.target.value })}
              placeholder="e.g. December paid budget — Meta +15%"
              className="w-full rounded-md border border-glass-border bg-card px-3 py-2 text-sm outline-none focus:border-brand-teal"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <select
                value={form.type}
                onChange={(e) => set({ type: e.target.value })}
                className="w-full rounded-md border border-glass-border bg-card px-2 py-2 text-sm outline-none focus:border-brand-teal"
              >
                {APPROVAL_TYPES.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Unit (optional)">
              <input
                value={form.unit}
                onChange={(e) => set({ unit: e.target.value })}
                placeholder="Hotels / Spa / …"
                className="w-full rounded-md border border-glass-border bg-card px-3 py-2 text-sm outline-none focus:border-brand-teal"
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Amount (optional, IDR)">
              <input
                value={form.amount}
                onChange={(e) => set({ amount: e.target.value })}
                placeholder="e.g. 12 M"
                inputMode="numeric"
                className="w-full rounded-md border border-glass-border bg-card px-3 py-2 text-sm outline-none focus:border-brand-teal"
              />
            </Field>
            <Field label="Due date (optional)">
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => set({ dueDate: e.target.value })}
                className="w-full rounded-md border border-glass-border bg-card px-3 py-2 text-sm outline-none focus:border-brand-teal"
              />
            </Field>
          </div>
          <Field label="Link (asset / brief, optional)">
            <input
              value={form.link}
              onChange={(e) => set({ link: e.target.value })}
              placeholder="https://…"
              className="w-full rounded-md border border-glass-border bg-card px-3 py-2 text-sm outline-none focus:border-brand-teal"
            />
          </Field>
          <Field label="Note (optional)">
            <textarea
              value={form.note}
              onChange={(e) => set({ note: e.target.value })}
              rows={2}
              placeholder="Context for the approver"
              className="w-full rounded-md border border-glass-border bg-card px-3 py-2 text-sm outline-none focus:border-brand-teal"
            />
          </Field>
        </div>
        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onSubmit}
            disabled={busy}
            className="rounded-md bg-brand-teal px-4 py-1.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "Submitting…" : "Submit request"}
          </button>
        </div>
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
  render,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  render: (v: string) => string;
}) {
  return (
    <label className="inline-flex items-center gap-1.5 rounded-md border border-glass-border bg-glass-strong px-2.5 py-1.5 shadow-soft backdrop-blur">
      <span className="text-xs text-muted-foreground">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bg-transparent text-xs font-medium text-foreground outline-none"
      >
        {options.map((o) => (
          <option key={o} value={o}>
            {render(o)}
          </option>
        ))}
      </select>
    </label>
  );
}
