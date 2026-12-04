"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import {
  extractExecSummaryAction,
  loadExecSummaryAction,
  saveExecSummaryAction,
} from "@/app/admin/data/actions";
import {
  UploadControls,
  type UploadImage,
} from "@/components/sales/upload-controls";
import {
  EXEC_SUMMARY_LINES,
  emptyExecForm,
  type ExecDept,
  type ExecForm,
} from "@/lib/sales/exec-summary";
import { cn } from "@/lib/utils";

type Series = "actual" | "budget" | "lastYear";
type PeriodStatus = "DRAFT" | "FINAL" | "NONE";

function thisMonth(): string {
  // Build a YYYY-MM without Date.now locale surprises (UTC is fine for a month).
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function ManualEntryManager({
  properties,
}: {
  properties: { code: string; name: string }[];
}) {
  const router = useRouter();
  const [property, setProperty] = useState(properties[0]?.code ?? "");
  const [period, setPeriod] = useState(thisMonth());
  const [form, setForm] = useState<ExecForm>(emptyExecForm());
  const [status, setStatus] = useState<PeriodStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState("");
  const [image, setImage] = useState<UploadImage>(null);
  const [busyKind, setBusyKind] = useState<null | "compile" | "save">(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const busy = busyKind !== null;
  const locked = status === "FINAL";
  const loadGen = useRef(0);

  // Load (or clear) the stored figures whenever the property/period changes.
  useEffect(() => {
    if (!property || !/^\d{4}-\d{2}$/.test(period)) return;
    const gen = ++loadGen.current;
    setLoading(true);
    setMsg(null);
    void (async () => {
      try {
        const r = await loadExecSummaryAction({ property, period });
        if (gen !== loadGen.current) return; // a newer load superseded this one
        if (r.ok) {
          setForm(r.form ?? emptyExecForm());
          setStatus(r.status ?? "NONE");
        } else {
          setForm(emptyExecForm());
          setStatus(null);
          setMsg({ ok: false, text: r.error ?? "Could not load this period." });
        }
      } finally {
        if (gen === loadGen.current) setLoading(false);
      }
    })();
  }, [property, period]);

  const setCell = (dept: ExecDept, series: Series, value: string) =>
    setForm((f) => ({ ...f, [dept]: { ...f[dept], [series]: value } }));

  function compile() {
    setMsg(null);
    setBusyKind("compile");
    void (async () => {
      try {
        const r = await extractExecSummaryAction({
          property,
          text: text.trim() || null,
          imageBase64: image?.base64 ?? null,
          imageMediaType: image?.mediaType ?? null,
        });
        if (r.ok && r.form) {
          const found = Object.keys(r.form);
          setForm((f) => {
            const next = { ...f };
            for (const [dept, cell] of Object.entries(r.form!)) {
              next[dept as ExecDept] = { ...next[dept as ExecDept], ...cell };
            }
            return next;
          });
          setMsg({
            ok: true,
            text: `Read ${found.length} line item(s) — review, then save.`,
          });
        } else {
          setMsg({ ok: false, text: r.error ?? "Could not read that." });
        }
      } catch {
        setMsg({ ok: false, text: "Could not compile — please try again." });
      } finally {
        setBusyKind(null);
      }
    })();
  }

  function save() {
    setMsg(null);
    setBusyKind("save");
    void (async () => {
      try {
        const r = await saveExecSummaryAction({ property, period, form });
        setMsg({ ok: r.ok, text: r.message });
        if (r.ok) {
          setStatus((s) => (s === "NONE" || s === null ? "DRAFT" : s));
          router.refresh();
        }
      } finally {
        setBusyKind(null);
      }
    })();
  }

  return (
    <div className="space-y-5">
      {/* Selectors */}
      <div className="flex flex-wrap items-end gap-4 rounded-lg border border-border bg-card p-4">
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Property
          <select
            value={property}
            onChange={(e) => setProperty(e.target.value)}
            className="rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground focus:border-brand-teal focus:outline-none"
          >
            {properties.map((p) => (
              <option key={p.code} value={p.code}>
                {p.code} — {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-muted-foreground">
          Month
          <input
            type="month"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            className="rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground focus:border-brand-teal focus:outline-none"
          />
        </label>
        <div className="ml-auto text-right text-xs">
          {loading ? (
            <span className="text-muted-foreground">Loading…</span>
          ) : status === "FINAL" ? (
            <span className="font-medium text-variance-negative">
              FINAL — locked for edits
            </span>
          ) : status === "DRAFT" ? (
            <span className="text-muted-foreground">
              Draft — editing saved figures
            </span>
          ) : status === "NONE" ? (
            <span className="text-brand-teal">
              New month — saving creates this period as a draft
            </span>
          ) : null}
        </div>
      </div>

      {/* Section (Executive Summary is the first live section) */}
      <div>
        <h3 className="text-sm font-semibold text-foreground">
          Executive Summary vs Budget
        </h3>
        <p className="mt-0.5 text-xs text-muted-foreground">
          The headline table the dashboard&rsquo;s Summary page reads. Type the
          figures, or paste / screenshot them and read with AI. Occupancy is
          entered as a percent (e.g. 72.50); every other line is IDR. More
          sections will join here later.
        </p>
      </div>

      {/* AI assist */}
      <UploadControls
        compact
        placeholder="Paste the Executive Summary vs Budget table (Occupancy, ADR, RevPAR, Room Revenue, F&B, Spa, Gallery, OOD, Total — Actual / Budget / Last Year)…"
        text={text}
        onText={setText}
        image={image}
        onImage={setImage}
        onCompile={compile}
        working={busyKind === "compile"}
        disabled={busy || locked}
      />

      {/* The nine line items */}
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="px-3 py-2">Line item</th>
              <th className="px-3 py-2 text-right">Actual</th>
              <th className="px-3 py-2 text-right">Budget</th>
              <th className="px-3 py-2 text-right">Last Year</th>
            </tr>
          </thead>
          <tbody>
            {EXEC_SUMMARY_LINES.map((line) => (
              <tr
                key={line.dept}
                className="border-b border-border/60 last:border-0"
              >
                <td className="px-3 py-2 text-foreground">
                  {line.label}
                  {line.kind === "percent" && (
                    <span className="ml-1 text-[11px] text-muted-foreground">
                      (%)
                    </span>
                  )}
                </td>
                {(["actual", "budget", "lastYear"] as Series[]).map(
                  (series) => (
                    <td key={series} className="px-3 py-2">
                      <input
                        value={form[line.dept][series]}
                        onChange={(e) =>
                          setCell(line.dept, series, e.target.value)
                        }
                        disabled={locked}
                        inputMode="decimal"
                        placeholder={
                          series === "lastYear"
                            ? "—"
                            : line.kind === "percent"
                              ? "72.50"
                              : "0"
                        }
                        className="w-32 rounded-md border border-border bg-card px-2 py-1 text-right text-xs tabular-nums text-foreground placeholder:text-muted-foreground focus:border-brand-teal focus:outline-none disabled:opacity-50"
                      />
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Save */}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={busy || locked}
          className="rounded-md bg-brand-gold px-4 py-2 text-sm font-medium text-brand-teal transition-colors hover:bg-brand-gold/90 disabled:opacity-50"
        >
          {busyKind === "save" ? "Saving…" : "Save Executive Summary"}
        </button>
        {msg && (
          <span
            className={cn(
              "text-xs",
              msg.ok ? "text-variance-positive" : "text-variance-negative",
            )}
          >
            {msg.text}
          </span>
        )}
      </div>
    </div>
  );
}
