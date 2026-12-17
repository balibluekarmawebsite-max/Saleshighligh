"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  ANALYTICS_NAV,
  DAILY_NAV,
  DASHBOARD_NAV,
  MOS_NAV,
  QR_NAV,
  WEEKLY_NAV,
  dailyHref,
  dashHref,
  mosSectionKey,
  projectForPath,
  weeklyHref,
  type DashNavItem,
} from "@/lib/nav";
import { cn } from "@/lib/utils";

function currentRel(pathname: string, base: string): string | null {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] !== base || parts.length < 3) return null;
  return parts.slice(3).join("/");
}

/** Horizontally scrollable section pills for small screens (phones/tablets). */
export function MobileNav({
  property,
  period,
  mosSections = null,
}: {
  property: string;
  period: string;
  mosSections?: string[] | null;
}) {
  const pathname = usePathname();
  const project = projectForPath(pathname);
  const isQr = project === "qr";
  const isMos = project === "mos";
  const isAnalytics = project === "analytics";
  const flatHome = isQr
    ? "/qr"
    : isMos
      ? "/marketing-os"
      : isAnalytics
        ? "/analytics"
        : null;
  const base =
    project === "weekly"
      ? "weekly"
      : project === "daily"
        ? "daily"
        : "dashboard";
  const rel = flatHome ? null : currentRel(pathname, base);
  const navItems: DashNavItem[] = isQr
    ? QR_NAV
    : isMos
      ? MOS_NAV
      : isAnalytics
        ? ANALYTICS_NAV
        : project === "weekly"
          ? WEEKLY_NAV
          : project === "daily"
            ? DAILY_NAV
            : DASHBOARD_NAV;
  const visibleNav =
    isMos && mosSections
      ? navItems.filter((item) => {
          const key = mosSectionKey(item.href);
          return key === "home" || mosSections.includes(key);
        })
      : navItems;
  const hrefFor = (relPath: string) =>
    flatHome
      ? relPath
      : project === "weekly"
        ? weeklyHref(property, period, relPath)
        : project === "daily"
          ? dailyHref(property, period, relPath)
          : dashHref(property, period, relPath);

  return (
    <nav className="glass-bar flex gap-2 overflow-x-auto border-b border-glass-border px-4 py-2 lg:hidden">
      {visibleNav.map((item) => {
        const active = flatHome
          ? item.href === flatHome
            ? pathname === flatHome ||
              (isQr &&
                pathname.startsWith("/qr/") &&
                !pathname.startsWith("/qr/new"))
            : pathname === item.href || pathname.startsWith(`${item.href}/`)
          : rel !== null &&
            (item.href === ""
              ? rel === ""
              : rel === item.href ||
                rel.startsWith(`${item.href}/`) ||
                (item.aliases?.some(
                  (a) => rel === a || rel.startsWith(`${a}/`),
                ) ??
                  false));
        return (
          <Link
            key={item.href || "overview"}
            href={hrefFor(item.href)}
            aria-current={active ? "page" : undefined}
            className={cn(
              "whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium transition-colors",
              active
                ? "border-glass-border bg-accent text-accent-foreground shadow-soft"
                : "border-glass-border text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
