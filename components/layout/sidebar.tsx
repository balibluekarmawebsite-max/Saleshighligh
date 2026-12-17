"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Building2, ChevronDown, Settings } from "lucide-react";

import { SignOutButton } from "@/components/auth/sign-out-button";
import {
  ADMIN_NAV,
  ANALYTICS_NAV,
  DAILY_NAV,
  DASHBOARD_NAV,
  MOS_NAV,
  PROJECTS,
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

/** Path relative to /{base}/[property]/[period] for the current URL, or null. */
function currentRel(pathname: string, base: string): string | null {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] !== base || parts.length < 3) return null;
  return parts.slice(3).join("/");
}

export function Sidebar({
  property,
  period,
  userEmail = null,
  canQr = false,
  canMos = false,
  mosSections = null,
}: {
  property: string;
  period: string;
  userEmail?: string | null;
  canQr?: boolean;
  canMos?: boolean;
  mosSections?: string[] | null;
}) {
  const pathname = usePathname();

  // Admin section is collapsible; the choice is remembered per browser.
  const [adminOpen, setAdminOpen] = useState(true);
  useEffect(() => {
    try {
      setAdminOpen(localStorage.getItem("bk.sidebar.adminOpen") !== "0");
    } catch {
      // localStorage unavailable (private mode / blocked) — keep default.
    }
  }, []);
  const toggleAdmin = () =>
    setAdminOpen((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("bk.sidebar.adminOpen", next ? "1" : "0");
      } catch {
        // ignore write failures
      }
      return next;
    });

  const project = projectForPath(pathname);
  const isGroup = property === "GROUP";
  const isQr = project === "qr";
  const isMos = project === "mos";
  const isAnalytics = project === "analytics";
  // QR Codes, Marketing OS and Marketing Analytics are "flat" areas: their nav
  // hrefs are absolute, not scoped to /[property]/[period]. Home = project root.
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
  // In Marketing OS, hide sub-sections the user may not open (Home always shown).
  const visibleNav =
    isMos && mosSections
      ? navItems.filter((item) => {
          const key = mosSectionKey(item.href);
          return key === "home" || mosSections.includes(key);
        })
      : navItems;
  const hrefFor = (relPath: string) =>
    flatHome
      ? relPath // QR_NAV / MOS_NAV hrefs are absolute
      : project === "weekly"
        ? weeklyHref(property, period, relPath)
        : project === "daily"
          ? dailyHref(property, period, relPath)
          : dashHref(property, period, relPath);

  return (
    <aside className="glass-bar hidden h-screen w-64 shrink-0 flex-col border-r border-glass-border lg:flex">
      {/* Brand header */}
      <div className="flex h-16 items-center gap-3 border-b border-border px-6">
        <div className="flex h-9 w-9 items-center justify-center rounded-md bg-primary">
          <span className="text-sm font-bold tracking-tight text-primary-foreground">
            BK
          </span>
        </div>
        <div className="leading-tight">
          <p className="text-sm font-semibold text-foreground">Blue Karma</p>
          <p className="text-xs text-muted-foreground">Reporting</p>
        </div>
      </div>

      {/* Project switcher — shown in every area for consistent navigation */}
      <div className="space-y-1 border-b border-border px-3 py-3">
        <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Projects
        </p>
        {PROJECTS.filter(
          (p) => (p.key !== "qr" || canQr) && (p.key !== "mos" || canMos),
        ).map((p) => {
          const ProjIcon = p.icon;
          const activeProj = p.key === project;
          return (
            <Link
              key={p.key}
              href={p.href}
              aria-current={activeProj ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-semibold transition-colors",
                activeProj
                  ? "bg-accent text-accent-foreground shadow-soft"
                  : "text-muted-foreground hover:bg-accent/60 hover:text-accent-foreground",
              )}
            >
              <ProjIcon className="h-4 w-4 shrink-0" />
              <span>{p.label}</span>
            </Link>
          );
        })}
      </div>

      {/* Active project's sections */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {project === "sales" && isGroup ? (
          <Link
            href={`/dashboard/GROUP/${period}`}
            aria-current="page"
            className="flex items-center gap-3 rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-foreground"
          >
            <span
              className="h-4 w-0.5 rounded-full bg-[hsl(var(--brand-gold))]"
              aria-hidden
            />
            <Building2 className="h-4 w-4 shrink-0" />
            <span>Group Overview</span>
          </Link>
        ) : (
          visibleNav.map((item) => {
            const Icon = item.icon;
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
              <div key={item.href || "overview"}>
                <Link
                  href={hrefFor(item.href)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-accent text-accent-foreground shadow-soft"
                      : "text-muted-foreground hover:bg-accent/60 hover:text-accent-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "h-4 w-0.5 rounded-full",
                      active ? "bg-[hsl(var(--brand-gold))]" : "bg-transparent",
                    )}
                    aria-hidden
                  />
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </Link>

                {item.children && active && (
                  <div className="ml-9 mt-1 space-y-1 border-l border-border pl-3">
                    {item.children.map((child) => {
                      const childActive = rel === child.href;
                      return (
                        <Link
                          key={child.href}
                          href={hrefFor(child.href)}
                          aria-current={childActive ? "page" : undefined}
                          className={cn(
                            "block rounded-md px-2 py-1.5 text-sm transition-colors",
                            childActive
                              ? "font-medium text-primary"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {child.label}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })
        )}
      </nav>

      {/* Shared admin (collapsible) + sign out */}
      <div className="space-y-1 border-t border-border px-3 py-4">
        <button
          type="button"
          onClick={toggleAdmin}
          aria-expanded={adminOpen}
          aria-controls="sidebar-admin-nav"
          className="flex w-full items-center justify-between gap-2 rounded-md px-3 pb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground transition-colors hover:text-foreground"
        >
          <span className="flex items-center gap-2">
            <Settings className="h-3.5 w-3.5" /> Admin
          </span>
          <ChevronDown
            className={cn(
              "h-3.5 w-3.5 transition-transform",
              adminOpen ? "" : "-rotate-90",
            )}
            aria-hidden
          />
        </button>
        {adminOpen && (
          <div id="sidebar-admin-nav" className="space-y-1">
            {ADMIN_NAV.map((item) => {
              const active = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.ready ? item.href : "#"}
                  aria-disabled={!item.ready}
                  className={cn(
                    "flex items-center justify-between rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                    active
                      ? "bg-accent text-accent-foreground"
                      : item.ready
                        ? "text-muted-foreground hover:bg-accent/60 hover:text-accent-foreground"
                        : "cursor-not-allowed text-muted-foreground/50",
                  )}
                >
                  <span>{item.label}</span>
                  {!item.ready && <span className="text-[10px]">soon</span>}
                </Link>
              );
            })}
          </div>
        )}
        {userEmail && (
          <div className="mt-2 border-t border-border pt-2">
            <SignOutButton email={userEmail} />
          </div>
        )}
      </div>
    </aside>
  );
}
