"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { PieChart } from "lucide-react";

import { analyticsSectionTitle } from "@/lib/nav";
import { cn } from "@/lib/utils";

const PROPERTY_TABS: { value: string; label: string }[] = [
  { value: "GROUP", label: "Group" },
  { value: "BKDS", label: "Seminyak" },
  { value: "BKDU", label: "Ubud" },
  { value: "BKV", label: "Village" },
];

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const SELECT_CLASS =
  "rounded-md border border-glass-border bg-transparent px-2 py-1 text-xs font-medium text-foreground focus:outline-none focus:ring-1 focus:ring-brand-teal disabled:opacity-40";

/** Keys the filter query understands; "" clears a key. */
type FilterOverrides = Partial<{
  property: string;
  year: string;
  month: string;
  from: string;
  to: string;
  compare: string;
}>;

/**
 * Persistent header for the Marketing Analytics area: the section title plus the
 * global filters — property, year, month, a custom date range, and the variance
 * comparison basis — all driven through the URL query so every (server-rendered)
 * page reads the same `?property=&year=&month=&from=&to=&compare=`.
 */
export function AnalyticsContextBar({ years }: { years: number[] }) {
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();

  const activeProperty = (params.get("property") ?? "GROUP").toUpperCase();
  const activeYear = params.get("year") ?? String(years[0] ?? new Date().getFullYear());
  const activeMonth = params.get("month") ?? "";
  const activeCompare = params.get("compare") === "prev" ? "prev" : "ly";
  const curFrom = params.get("from") ?? "";
  const curTo = params.get("to") ?? "";
  const hasRange = Boolean(curFrom && curTo);
  const isAllYears = activeYear === "all";

  const hrefWith = (overrides: FilterOverrides): string => {
    const current: Required<FilterOverrides> = {
      property: activeProperty,
      year: activeYear,
      month: activeMonth,
      from: curFrom,
      to: curTo,
      compare: activeCompare,
    };
    const merged = { ...current, ...overrides };
    const sp = new URLSearchParams();
    const put = (k: string, v: string) => {
      if (v) sp.set(k, v);
    };
    put("property", merged.property);
    put("year", merged.year);
    put("month", merged.month);
    put("from", merged.from);
    put("to", merged.to);
    if (merged.compare && merged.compare !== "ly") sp.set("compare", merged.compare);
    return `${pathname}?${sp.toString()}`;
  };

  const go = (overrides: FilterOverrides) => router.push(hrefWith(overrides));

  const yearChoices: string[] = [...years.map(String), "all"];

  return (
    <header className="glass-bar border-b border-glass-border px-4 py-3 sm:px-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <h1 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-foreground">
          <span className="flex h-8 w-8 items-center justify-center rounded-md bg-brand-teal/10 text-brand-teal">
            <PieChart className="h-4 w-4" aria-hidden />
          </span>
          {analyticsSectionTitle(pathname)}
        </h1>

        <div className="flex flex-wrap items-center gap-2">
          {/* Property switcher */}
          <div className="flex items-center gap-1 rounded-lg border border-glass-border p-1">
            {PROPERTY_TABS.map((t) => {
              const active = t.value === activeProperty;
              return (
                <Link
                  key={t.value}
                  href={hrefWith({ property: t.value })}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "rounded-md px-3 py-1 text-xs font-medium transition-colors",
                    active
                      ? "bg-accent text-accent-foreground shadow-soft"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t.label}
                </Link>
              );
            })}
          </div>

          {/* Year switcher — selecting a year clears any custom range. */}
          <div className="flex items-center gap-1 rounded-lg border border-glass-border p-1">
            {yearChoices.map((y) => {
              const active = !hasRange && y === activeYear;
              return (
                <Link
                  key={y}
                  href={
                    y === "all"
                      ? hrefWith({ year: "all", month: "", from: "", to: "" })
                      : hrefWith({ year: y, from: "", to: "" })
                  }
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                    active
                      ? "bg-accent text-accent-foreground shadow-soft"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {y === "all" ? "All" : y}
                </Link>
              );
            })}
          </div>

          {/* Month — narrows to a single calendar month of the selected year. */}
          <select
            aria-label="Month"
            className={SELECT_CLASS}
            value={hasRange ? "" : activeMonth}
            disabled={isAllYears}
            onChange={(e) => go({ month: e.target.value, from: "", to: "" })}
          >
            <option value="">Full year</option>
            {MONTHS_SHORT.map((m, i) => (
              <option key={m} value={String(i + 1)}>
                {m}
              </option>
            ))}
          </select>

          {/* Custom date range (overrides year + month when applied). Keyed to the
              URL values so it re-syncs when the range is cleared elsewhere. */}
          <DateRangeControl
            key={`${curFrom}|${curTo}`}
            curFrom={curFrom}
            curTo={curTo}
            hasRange={hasRange}
            onApply={(from, to) => go({ from, to, month: "" })}
            onClear={() => go({ from: "", to: "" })}
          />

          {/* Compare basis for the variance deltas. */}
          <select
            aria-label="Compare against"
            className={SELECT_CLASS}
            value={activeCompare}
            onChange={(e) => go({ compare: e.target.value })}
          >
            <option value="ly">vs Last Year</option>
            <option value="prev">vs Previous Period</option>
          </select>
        </div>
      </div>
    </header>
  );
}

/** From/To date pickers with Apply + Clear; local state seeds from the URL. */
function DateRangeControl({
  curFrom,
  curTo,
  hasRange,
  onApply,
  onClear,
}: {
  curFrom: string;
  curTo: string;
  hasRange: boolean;
  onApply: (from: string, to: string) => void;
  onClear: () => void;
}) {
  const [from, setFrom] = useState(curFrom);
  const [to, setTo] = useState(curTo);
  const canApply = Boolean(from && to && from <= to);

  return (
    <div
      className={cn(
        "flex items-center gap-1 rounded-lg border p-1",
        hasRange ? "border-brand-teal/60 bg-brand-teal/5" : "border-glass-border",
      )}
    >
      <input
        type="date"
        aria-label="Range start"
        value={from}
        onChange={(e) => setFrom(e.target.value)}
        className="rounded-md bg-transparent px-1.5 py-0.5 text-xs text-foreground focus:outline-none"
      />
      <span className="text-xs text-muted-foreground">→</span>
      <input
        type="date"
        aria-label="Range end"
        value={to}
        onChange={(e) => setTo(e.target.value)}
        className="rounded-md bg-transparent px-1.5 py-0.5 text-xs text-foreground focus:outline-none"
      />
      <button
        type="button"
        disabled={!canApply}
        onClick={() => onApply(from, to)}
        className="rounded-md bg-brand-teal px-2 py-0.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
      >
        Apply
      </button>
      {hasRange && (
        <button
          type="button"
          aria-label="Clear date range"
          onClick={onClear}
          className="rounded-md px-1.5 py-0.5 text-xs text-muted-foreground hover:text-foreground"
        >
          ✕
        </button>
      )}
    </div>
  );
}
