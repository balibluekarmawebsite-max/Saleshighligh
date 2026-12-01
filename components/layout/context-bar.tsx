"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Building2, ChevronDown } from "lucide-react";

import { ExportModal } from "@/components/dashboard/export-modal";
import { NewPeriodButton } from "@/components/dashboard/new-period-button";
import {
  GROUP_CODE,
  type PeriodOption,
  type PropertyOption,
} from "@/lib/dashboard-data";
import { sectionTitle } from "@/lib/nav";
import { cn } from "@/lib/utils";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function monthLabel(period: string): string {
  const [y, m] = period.split("-");
  const idx = Number(m) - 1;
  return `${MONTHS[idx] ?? m} ${y}`;
}

function relFromPath(pathname: string): string {
  const parts = pathname.split("/").filter(Boolean);
  return parts.slice(3).join("/");
}

export function ContextBar({
  properties,
  periodsByProperty,
  property,
  period,
  canCreate = false,
}: {
  properties: PropertyOption[];
  periodsByProperty: Record<string, PeriodOption[]>;
  property: string;
  period: string;
  canCreate?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const rel = relFromPath(pathname);
  const scope = searchParams.get("scope") === "ytd" ? "YTD" : "MTD";

  const periods = periodsByProperty[property] ?? [];
  const currentStatus = periods.find((p) => p.period === period)?.status;

  function build(prop: string, per: string, s: "MTD" | "YTD" = scope): string {
    const base = rel
      ? `/dashboard/${prop}/${per}/${rel}`
      : `/dashboard/${prop}/${per}`;
    return s === "YTD" ? `${base}?scope=ytd` : base;
  }

  const switcher: { code: string; label: string }[] = [
    ...properties.map((p) => ({ code: p.code, label: p.code })),
    { code: GROUP_CODE, label: "Group" },
  ];

  return (
    <header className="glass-bar flex min-h-16 flex-col gap-3 border-b border-glass-border px-4 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex items-center gap-2">
        <h1 className="text-base font-semibold text-foreground">
          {sectionTitle(rel)}
        </h1>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* Property switcher */}
        <div className="seg items-center">
          <Building2
            className="mx-1 h-4 w-4 text-muted-foreground"
            aria-hidden
          />
          {switcher.map((p) => {
            const targetPeriod =
              p.code === property
                ? period
                : (periodsByProperty[p.code]?.[0]?.period ?? period);
            // Group is a single consolidated page (not per-section).
            const href =
              p.code === GROUP_CODE
                ? `/dashboard/${GROUP_CODE}/${targetPeriod}`
                : build(p.code, targetPeriod);
            return (
              <Link
                key={p.code}
                href={href}
                aria-current={p.code === property ? "page" : undefined}
                className={cn(
                  "seg-item px-2.5 py-1 text-sm",
                  p.code === property ? "seg-item-active" : "",
                )}
              >
                {p.label}
              </Link>
            );
          })}
        </div>

        {/* Month-Year picker */}
        <div className="relative inline-flex items-center">
          <select
            value={period}
            onChange={(e) => router.push(build(property, e.target.value))}
            className="h-9 appearance-none rounded-full border border-glass-border bg-glass-strong pl-3 pr-8 text-sm text-foreground shadow-soft backdrop-blur"
            aria-label="Report month"
          >
            {periods.length === 0 && (
              <option value={period}>{monthLabel(period)}</option>
            )}
            {periods.map((p) => (
              <option key={p.period} value={p.period}>
                {monthLabel(p.period)}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 h-4 w-4 text-muted-foreground" />
        </div>
        {currentStatus && (
          <span className="rounded-full border border-[hsl(var(--brand-gold))]/40 bg-[hsl(var(--brand-gold))]/10 px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-[hsl(var(--gold-ink))]">
            {currentStatus === "FINAL" ? "Final" : "Draft"}
          </span>
        )}

        {/* Add a new report month (editor/admin; not for the consolidated Group view) */}
        {canCreate && property !== GROUP_CODE && (
          <NewPeriodButton
            property={property}
            latestPeriod={periods[0]?.period}
          />
        )}

        {/* MTD / YTD toggle */}
        <div className="seg">
          {(["MTD", "YTD"] as const).map((s) => (
            <Link
              key={s}
              href={build(property, period, s)}
              aria-current={scope === s ? "page" : undefined}
              className={cn(
                "seg-item px-2.5 py-1 text-xs",
                scope === s ? "seg-item-active" : "",
              )}
            >
              {s}
            </Link>
          ))}
        </div>

        <ExportModal property={property} period={period} />
      </div>
    </header>
  );
}
