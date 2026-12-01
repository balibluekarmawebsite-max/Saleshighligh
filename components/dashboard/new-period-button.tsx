"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { Plus } from "lucide-react";

import { createReportPeriod } from "@/app/dashboard/actions";

/** Default to the month after the newest existing period, else the current month. */
function nextMonth(latest?: string): string {
  const now = new Date();
  let year = now.getUTCFullYear();
  let month = now.getUTCMonth() + 1; // 1..12
  if (latest && /^\d{4}-\d{2}$/.test(latest)) {
    const parts = latest.split("-");
    year = Number(parts[0]);
    month = Number(parts[1]) + 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return `${year}-${String(month).padStart(2, "0")}`;
}

/**
 * "New month" control for the context bar: pick a month, create an empty draft
 * report period for the current property, and jump to its Summary page. Only
 * rendered for users who can edit the property (gated again server-side).
 */
export function NewPeriodButton({
  property,
  latestPeriod,
}: {
  property: string;
  latestPeriod?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => nextMonth(latestPeriod));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const ref = useRef<HTMLDivElement>(null);

  // Close on click-outside / Escape.
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node))
        setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function submit() {
    setError(null);
    startTransition(async () => {
      const res = await createReportPeriod(property, month);
      if (!res.ok || !res.period) {
        setError(res.message ?? "Could not create the month.");
        return;
      }
      setOpen(false);
      router.push(`/dashboard/${property}/${res.period}/summary`);
      router.refresh();
    });
  }

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => {
          setError(null);
          setMonth(nextMonth(latestPeriod));
          setOpen((v) => !v);
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-glass-border bg-glass-strong px-3 text-sm font-medium text-foreground shadow-soft backdrop-blur transition-colors hover:bg-accent/60"
      >
        <Plus className="h-4 w-4" aria-hidden />
        New month
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Add a report month"
          className="absolute right-0 top-11 z-30 w-72 rounded-card border border-glass-border bg-glass-strong p-3 shadow-lg backdrop-blur"
        >
          <p className="text-sm font-semibold text-foreground">
            Add a report month
          </p>
          <p className="mb-2.5 mt-0.5 text-xs text-muted-foreground">
            Creates an empty{" "}
            <span className="font-medium text-foreground">{property}</span>{" "}
            draft you can fill in with imports or manual entry.
          </p>

          <label
            className="mb-1 block text-xs font-medium text-muted-foreground"
            htmlFor="new-period-month"
          >
            Month
          </label>
          <input
            id="new-period-month"
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="h-9 w-full rounded-md border border-glass-border bg-background px-2 text-sm text-foreground"
          />

          {error && (
            <p className="mt-2 text-xs text-variance-negative">{error}</p>
          )}

          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-md px-2.5 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={pending}
              className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              {pending ? "Adding…" : "Add month"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
