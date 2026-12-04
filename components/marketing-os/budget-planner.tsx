"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Sparkles, Trash2, X } from "lucide-react";

import {
  UploadControls,
  type UploadImage,
} from "@/components/sales/upload-controls";
import {
  BUDGET_CHANNELS,
  BUDGET_UNITS,
  channelLabel,
  isAdChannel,
  parseBudgetAmount,
  unitLabel,
  type BudgetPlanDraft,
  type BudgetPlanRow,
} from "@/lib/marketing-os/budget";
import { formatIDRCompact } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  extractBudgetAction,
  saveBudgetPlanAction,
} from "@/app/marketing-os/budget/actions";

interface Row {
  unit: string;
  channel: string;
  planned: string;
  actual: string;
}

function rowsForMonth(plans: BudgetPlanRow[], month: string): Row[] {
  return plans
    .filter((p) => p.month === month)
    .map((p) => ({
      unit: p.unit,
      channel: p.channel,
      planned: p.planned ? String(p.planned) : "",
      actual: p.actual !== null ? String(p.actual) : "",
    }));
}

function thisMonth(today: string): string {
  return today.slice(0, 7);
}

export function BudgetPlanner({
  initial,
}: {
  initial: { plans: BudgetPlanRow[]; months: string[]; today: string };
}) {
  const [plans, setPlans] = useState<BudgetPlanRow[]>(initial.plans);
  const [month, setMonth] = useState(
    initial.months[0] ?? thisMonth(initial.today),
  );
  const [rows, setRows] = useState<Row[]>(
    rowsForMonth(initial.plans, initial.months[0] ?? thisMonth(initial.today)),
  );
  const [impOpen, setImpOpen] = useState(false);
  const [impText, setImpText] = useState("");
  const [impImage, setImpImage] = useState<UploadImage>(null);
  const [impBusy, setImpBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  function switchMonth(m: string) {
    setMonth(m);
    setRows(rowsForMonth(plans, m));
    setNote(null);
  }

  function setRow(i: number, patch: Partial<Row>) {
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  }
  function addRow() {
    // default to the first unit/channel not yet used, else HOTELS/META
    setRows((rs) => [
      ...rs,
      { unit: "HOTELS", channel: "META", planned: "", actual: "" },
    ]);
  }
  function removeRow(i: number) {
    setRows((rs) => rs.filter((_, j) => j !== i));
  }

  const totalPlanned = useMemo(
    () => rows.reduce((s, r) => s + (parseBudgetAmount(r.planned) ?? 0), 0),
    [rows],
  );

  async function runImport() {
    setImpBusy(true);
    setNote(null);
    const r = await extractBudgetAction({
      text: impText.trim() || null,
      image: impImage
        ? { data: impImage.base64, mediaType: impImage.mediaType }
        : null,
    });
    if (r.ok && r.lines) {
      mergeDrafts(r.lines);
      setImpOpen(false);
      setImpText("");
      setImpImage(null);
      setNote({
        ok: true,
        text: `AI added ${r.lines.length} line${r.lines.length === 1 ? "" : "s"} — review and Save.`,
      });
    } else {
      setNote({ ok: false, text: r.error ?? "AI import failed." });
    }
    setImpBusy(false);
  }

  function mergeDrafts(drafts: BudgetPlanDraft[]) {
    setRows((rs) => {
      const byKey = new Map(
        rs.map((r) => [`${r.unit}|${r.channel}`, { ...r }]),
      );
      for (const d of drafts) {
        byKey.set(`${d.unit}|${d.channel}`, {
          unit: d.unit,
          channel: d.channel,
          planned: String(d.planned),
          actual: d.actual !== null ? String(d.actual) : "",
        });
      }
      return Array.from(byKey.values());
    });
  }

  async function save() {
    setSaving(true);
    setNote(null);
    const lines: BudgetPlanDraft[] = rows.map((r) => ({
      unit: r.unit,
      channel: r.channel,
      planned: parseBudgetAmount(r.planned) ?? 0,
      actual: isAdChannel(r.channel) ? null : parseBudgetAmount(r.actual),
    }));
    // Include removed existing lines as zero so the server deletes them.
    const gridKeys = new Set(rows.map((r) => `${r.unit}|${r.channel}`));
    for (const p of plans.filter((p) => p.month === month)) {
      if (!gridKeys.has(`${p.unit}|${p.channel}`))
        lines.push({
          unit: p.unit,
          channel: p.channel,
          planned: 0,
          actual: null,
        });
    }
    const r = await saveBudgetPlanAction({ month, lines });
    if (r.ok && r.plans) {
      setPlans(r.plans);
      setRows(rowsForMonth(r.plans, month));
      setNote({ ok: true, text: "Budget saved." });
    } else {
      setNote({ ok: false, text: r.error ?? "Could not save." });
    }
    setSaving(false);
  }

  return (
    <div className="space-y-5">
      {/* Month + actions */}
      <section className="flex flex-wrap items-center gap-3">
        <label className="inline-flex items-center gap-2 rounded-md border border-glass-border bg-glass-strong px-3 py-1.5 text-sm shadow-soft backdrop-blur">
          <span className="text-xs text-muted-foreground">Month</span>
          <input
            type="month"
            value={month}
            onChange={(e) => switchMonth(e.target.value)}
            className="bg-transparent text-sm font-medium text-foreground outline-none"
          />
        </label>
        <button
          type="button"
          onClick={() => setImpOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-md border border-glass-border bg-glass-strong px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-soft backdrop-blur transition-colors hover:text-foreground"
        >
          <Sparkles className="h-3.5 w-3.5" /> Import with AI
        </button>
        <span className="ml-auto text-sm text-muted-foreground">
          Total planned:{" "}
          <span className="font-semibold text-foreground">
            {formatIDRCompact(totalPlanned)}
          </span>
        </span>
      </section>

      {impOpen && (
        <div className="rounded-card border border-glass-border bg-glass-strong p-4 shadow-soft backdrop-blur">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold text-foreground">
              Paste a budget table or attach a screenshot
            </p>
            <button
              type="button"
              onClick={() => setImpOpen(false)}
              className="text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <UploadControls
            placeholder="e.g. Meta Ads — Hotels — Rp 90 M; Influencers — Spa — 40 jt …"
            text={impText}
            onText={setImpText}
            image={impImage}
            onImage={setImpImage}
            onCompile={runImport}
            working={impBusy}
            disabled={impBusy}
          />
        </div>
      )}

      {note && (
        <p
          className={cn(
            "rounded-md border px-3 py-2 text-sm",
            note.ok
              ? "border-variance-positive/30 bg-variance-positive/10 text-variance-positive"
              : "border-variance-negative/30 bg-variance-negative/10 text-variance-negative",
          )}
        >
          {note.text}
        </p>
      )}

      {/* Grid */}
      <div className="overflow-x-auto rounded-card border border-glass-border bg-glass-strong p-2 shadow-soft backdrop-blur">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
              <th className="px-2 py-2 font-medium">Unit</th>
              <th className="px-2 py-2 font-medium">Channel</th>
              <th className="px-2 py-2 text-right font-medium">
                Planned (IDR)
              </th>
              <th className="px-2 py-2 text-right font-medium">Actual (IDR)</th>
              <th className="w-8 px-2 py-2" />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-2 py-6 text-center text-sm text-muted-foreground"
                >
                  No budget lines for this month yet. Add one or import with AI.
                </td>
              </tr>
            ) : (
              rows.map((r, i) => {
                const ad = isAdChannel(r.channel);
                return (
                  <tr key={i} className="border-glass-border/60 border-t">
                    <td className="px-2 py-1.5">
                      <select
                        value={r.unit}
                        onChange={(e) => setRow(i, { unit: e.target.value })}
                        className="w-full rounded-md border border-glass-border bg-background px-2 py-1 text-sm outline-none focus:border-brand-teal"
                      >
                        {BUDGET_UNITS.map((u) => (
                          <option key={u.key} value={u.key}>
                            {u.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1.5">
                      <select
                        value={r.channel}
                        onChange={(e) => setRow(i, { channel: e.target.value })}
                        className="w-full rounded-md border border-glass-border bg-background px-2 py-1 text-sm outline-none focus:border-brand-teal"
                      >
                        {BUDGET_CHANNELS.map((c) => (
                          <option key={c.key} value={c.key}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        value={r.planned}
                        onChange={(e) => setRow(i, { planned: e.target.value })}
                        placeholder="e.g. 90 M"
                        inputMode="numeric"
                        className="w-32 rounded-md border border-glass-border bg-background px-2 py-1 text-right text-sm tabular-nums outline-none focus:border-brand-teal"
                      />
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      {ad ? (
                        <span
                          className="text-xs text-muted-foreground"
                          title="Actual spend for ad channels is pulled from the Digital Ads dashboard"
                        >
                          from Ads
                        </span>
                      ) : (
                        <input
                          value={r.actual}
                          onChange={(e) =>
                            setRow(i, { actual: e.target.value })
                          }
                          placeholder="optional"
                          inputMode="numeric"
                          className="w-32 rounded-md border border-glass-border bg-background px-2 py-1 text-right text-sm tabular-nums outline-none focus:border-brand-teal"
                        />
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-right">
                      <button
                        type="button"
                        onClick={() => removeRow(i)}
                        aria-label="Remove line"
                        className="text-muted-foreground transition-colors hover:text-variance-negative"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={addRow}
          className="inline-flex items-center gap-1.5 rounded-md border border-glass-border bg-glass-strong px-3 py-1.5 text-sm font-medium text-muted-foreground shadow-soft backdrop-blur transition-colors hover:text-foreground"
        >
          <Plus className="h-3.5 w-3.5" /> Add line
        </button>
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="rounded-md bg-brand-teal px-4 py-1.5 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save budget"}
        </button>
        <Link
          href="/marketing-os/budget"
          className="ml-auto text-sm font-medium text-brand-teal hover:underline"
        >
          View Budget Dashboard →
        </Link>
      </div>

      <p className="text-xs text-muted-foreground">
        Enter the <strong>planned</strong> budget per unit and channel. For the
        ad channels (
        {BUDGET_CHANNELS.filter((c) => isAdChannel(c.key))
          .map((c) => channelLabel(c.key))
          .join(", ")}
        ) the <strong>actual</strong> spend is pulled automatically from the
        Digital Ads dashboard — you only enter a manual actual for the other
        channels (
        {BUDGET_CHANNELS.filter((c) => !isAdChannel(c.key))
          .map((c) => channelLabel(c.key))
          .join(", ")}
        ). Amounts accept “90 M”, “40 jt” or full numbers; clearing a line
        removes it. Units:{" "}
        {BUDGET_UNITS.map((u) => unitLabel(u.key)).join(", ")}.
      </p>
    </div>
  );
}
