"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { PieChart } from "lucide-react";

import { analyticsSectionTitle } from "@/lib/nav";
import { cn } from "@/lib/utils";

const PROPERTY_TABS: { value: string; label: string }[] = [
  { value: "GROUP", label: "Group" },
  { value: "BKDS", label: "Seminyak" },
  { value: "BKDU", label: "Ubud" },
  { value: "BKV", label: "Village" },
];

/**
 * Persistent header for the Marketing Analytics area: the section title plus the
 * global property + year filters, both driven through the URL query so every
 * page (server-rendered) reads the same `?property=&year=`.
 */
export function AnalyticsContextBar({ years }: { years: number[] }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const activeProperty = (params.get("property") ?? "GROUP").toUpperCase();
  const activeYear = params.get("year") ?? String(years[0] ?? new Date().getFullYear());

  const hrefWith = (next: { property?: string; year?: string }) => {
    const sp = new URLSearchParams();
    sp.set("property", next.property ?? activeProperty);
    sp.set("year", next.year ?? activeYear);
    return `${pathname}?${sp.toString()}`;
  };

  const yearChoices: string[] = [...years.map(String), "all"];

  return (
    <header className="glass-bar border-b border-glass-border px-4 py-3 sm:px-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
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

          {/* Year switcher */}
          <div className="flex items-center gap-1 rounded-lg border border-glass-border p-1">
            {yearChoices.map((y) => {
              const active = y === activeYear;
              return (
                <Link
                  key={y}
                  href={hrefWith({ year: y })}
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
        </div>
      </div>
    </header>
  );
}
