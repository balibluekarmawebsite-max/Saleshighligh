import {
  BadgeCheck,
  BarChart3,
  BedDouble,
  Building2,
  CalendarClock,
  CalendarRange,
  Download,
  DownloadCloud,
  FileText,
  Flower2,
  FolderKanban,
  Globe2,
  Handshake,
  Images,
  LayoutDashboard,
  LineChart,
  ListChecks,
  Megaphone,
  PieChart,
  Plus,
  QrCode,
  Rocket,
  Settings,
  Share2,
  Table2,
  TrendingUp,
  Users,
  UtensilsCrossed,
  Wallet,
  type LucideIcon,
} from "lucide-react";

/** The top-level projects in the app. Each has its own section menu. */
export type ProjectKey = "sales" | "weekly" | "daily" | "qr" | "mos" | "analytics";

export interface ProjectDef {
  key: ProjectKey;
  label: string;
  /** Base path whose index resolves the project's default landing. */
  href: string;
  icon: LucideIcon;
}

export const PROJECTS: ProjectDef[] = [
  {
    key: "sales",
    label: "Sales Highlight",
    href: "/dashboard",
    icon: BarChart3,
  },
  {
    key: "weekly",
    label: "Weekly Reports",
    href: "/weekly",
    icon: CalendarRange,
  },
  { key: "daily", label: "Daily Report", href: "/daily", icon: CalendarClock },
  {
    key: "analytics",
    label: "Marketing Analytics",
    href: "/analytics",
    icon: PieChart,
  },
  {
    key: "mos",
    label: "Marketing Project Board",
    href: "/marketing-os",
    icon: Rocket,
  },
  { key: "qr", label: "QR Codes", href: "/qr", icon: QrCode },
];

/** Which project a pathname belongs to (defaults to sales). */
export function projectForPath(pathname: string): ProjectKey {
  if (pathname.startsWith("/weekly")) return "weekly";
  if (pathname.startsWith("/daily")) return "daily";
  if (pathname.startsWith("/analytics")) return "analytics";
  if (pathname.startsWith("/marketing-os")) return "mos";
  if (pathname.startsWith("/qr")) return "qr";
  return "sales";
}

/** A section link, relative to a project's /[property]/[period] root. */
export interface DashNavItem {
  label: string;
  /** Path relative to the period root. */
  href: string;
  icon: LucideIcon;
  children?: { label: string; href: string }[];
  /** Extra relative paths that should also mark this item active (e.g. editor → Weekly Reports). */
  aliases?: string[];
}

// ─── Sales Highlight (monthly) ──────────────────────────────────────────────

export const DASHBOARD_NAV: DashNavItem[] = [
  { label: "Executive Summary", href: "summary", icon: LayoutDashboard },
  {
    label: "Rooms Analytics",
    href: "rooms",
    icon: BedDouble,
    children: [
      { label: "Market & Accounts", href: "rooms/segments" },
      { label: "Room Types", href: "rooms/room-types" },
      { label: "Guests & Geography", href: "rooms/guests" },
    ],
  },
  { label: "Digital Ads & Reputation", href: "marketing", icon: Megaphone },
  { label: "Restaurant", href: "restaurant", icon: UtensilsCrossed },
  { label: "Spa & Wellness", href: "spa", icon: Flower2 },
  { label: "Market & Forecast", href: "market", icon: LineChart },
  { label: "Social Media & PR", href: "social", icon: Share2 },
  { label: "Action Plans & Promotions", href: "plans", icon: ListChecks },
];

// ─── Weekly Reports ─────────────────────────────────────────────────────────

export const WEEKLY_NAV: DashNavItem[] = [
  { label: "Dashboard", href: "dashboard", icon: LayoutDashboard },
  { label: "Trends", href: "trends", icon: LineChart },
  {
    label: "Weekly Reports",
    href: "reports",
    icon: FileText,
    aliases: ["editor"],
  },
  { label: "Budget & Last Year", href: "baseline", icon: Wallet },
  { label: "Request Scrape", href: "scrape", icon: DownloadCloud },
  { label: "Export Center", href: "export", icon: Download },
  { label: "Settings", href: "settings", icon: Settings },
];

// ─── Daily Report ───────────────────────────────────────────────────────────

export const DAILY_NAV: DashNavItem[] = [
  { label: "Occupancy Pick-Up", href: "pickup", icon: TrendingUp },
  { label: "Raw Data (VHP)", href: "raw", icon: Table2 },
];

// ─── QR Codes (flat area; hrefs are ABSOLUTE, not property/period scoped) ─────

export const QR_NAV: DashNavItem[] = [
  { label: "All QR Codes", href: "/qr", icon: QrCode },
  { label: "Create QR", href: "/qr/new", icon: Plus },
];

// ─── Marketing Analytics (flat area; hrefs ABSOLUTE; filters via query params) ─

export const ANALYTICS_NAV: DashNavItem[] = [
  { label: "Overview", href: "/analytics", icon: LayoutDashboard },
  { label: "Compare Properties", href: "/analytics/compare", icon: Building2 },
  { label: "Markets & Geography", href: "/analytics/markets", icon: Globe2 },
  { label: "Channels & Segments", href: "/analytics/channels", icon: Share2 },
  { label: "Product & Stay", href: "/analytics/product", icon: BedDouble },
  { label: "Seasonality", href: "/analytics/seasonality", icon: CalendarRange },
  { label: "Day of Week", href: "/analytics/patterns", icon: CalendarClock },
  { label: "Data Quality", href: "/analytics/data-quality", icon: BadgeCheck },
];

// ─── Marketing OS (flat area; hrefs are ABSOLUTE, not property/period scoped) ──

export const MOS_NAV: DashNavItem[] = [
  { label: "Home", href: "/marketing-os", icon: LayoutDashboard },
  { label: "Calendar", href: "/marketing-os/calendar", icon: CalendarRange },
  { label: "Projects", href: "/marketing-os/projects", icon: FolderKanban },
  {
    label: "Partnership",
    href: "/marketing-os/partnerships",
    icon: Handshake,
  },
  { label: "Deadlines", href: "/marketing-os/deadlines", icon: CalendarClock },
  { label: "Team Workload", href: "/marketing-os/workload", icon: Users },
  { label: "Budget", href: "/marketing-os/budget", icon: Wallet },
  { label: "Content Pipeline", href: "/marketing-os/content", icon: Images },
  { label: "Approvals", href: "/marketing-os/approvals", icon: BadgeCheck },
  { label: "Business Units", href: "/marketing-os/units", icon: Building2 },
  { label: "Asset Library", href: "/marketing-os/assets", icon: ListChecks },
];

/** The gate-able Marketing OS sub-sections (Home is always available). */
export const MOS_SECTIONS: { key: string; label: string }[] = [
  { key: "calendar", label: "Calendar" },
  { key: "projects", label: "Projects" },
  { key: "partnerships", label: "Partnership" },
  { key: "deadlines", label: "Deadlines" },
  { key: "workload", label: "Team Workload" },
  { key: "budget", label: "Budget" },
  { key: "content", label: "Content Pipeline" },
  { key: "approvals", label: "Approvals" },
  { key: "units", label: "Business Units" },
  { key: "assets", label: "Asset Library" },
];
export const MOS_SECTION_KEYS = MOS_SECTIONS.map((s) => s.key);

/** The section key for a Marketing OS href ("/marketing-os" → "home"). */
export function mosSectionKey(href: string): string {
  const seg = href.replace(/^\/marketing-os\/?/, "").split("/")[0] ?? "";
  return seg || "home";
}

/** Whether a user may open a Marketing OS section. Home is always allowed;
 *  ADMIN and an empty section list both mean "all". */
export function isMosSectionAllowed(
  key: string,
  opts: { role: string; sections: string[] },
): boolean {
  if (key === "home") return true;
  if (opts.role === "ADMIN") return true;
  return opts.sections.length === 0 || opts.sections.includes(key);
}

export interface AdminNavItem {
  label: string;
  href: string;
  ready: boolean;
}

export const ADMIN_NAV: AdminNavItem[] = [
  { label: "Import", href: "/admin/import", ready: true },
  { label: "Manual Entry", href: "/admin/data", ready: true },
  { label: "Templates", href: "/admin/template", ready: true },
  { label: "Email Delivery", href: "/admin/daily-email", ready: true },
  { label: "Scraper Health", href: "/admin/scraper", ready: true },
  { label: "Account Segments", href: "/admin/account-segments", ready: true },
  { label: "Room Type Names", href: "/admin/room-types", ready: true },
  { label: "Guests Import", href: "/admin/guests-import", ready: true },
  { label: "Arrival Analytics Import", href: "/admin/analytics-import", ready: true },
  { label: "Activity", href: "/admin/activity", ready: true },
  { label: "Users", href: "/admin/users", ready: true },
];

// ─── Sales Highlight hrefs + titles ─────────────────────────────────────────

/** Build an absolute Sales Highlight href from a property, period and relative path. */
export function dashHref(
  property: string,
  period: string,
  rel: string,
): string {
  const base = `/dashboard/${property}/${period}`;
  return rel ? `${base}/${rel}` : base;
}

/** Human title for a Sales Highlight section, given the path relative to the period root. */
export function sectionTitle(rel: string): string {
  if (rel === "") return "Executive Summary";
  for (const item of DASHBOARD_NAV) {
    if (item.href === rel) return item.label;
    const child = item.children?.find((c) => c.href === rel);
    if (child) return `${item.label} — ${child.label}`;
  }
  return "Dashboard";
}

// ─── Weekly Reports hrefs + titles ──────────────────────────────────────────

/** Build an absolute Weekly Reports href from a property, week id and relative path. */
export function weeklyHref(
  property: string,
  week: string,
  rel: string,
): string {
  const base = `/weekly/${property}/${week}`;
  return rel ? `${base}/${rel}` : base;
}

/** Human title for a Weekly Reports section, given the path relative to the week root. */
export function weeklySectionTitle(rel: string): string {
  if (rel === "") return "Dashboard";
  for (const item of WEEKLY_NAV) {
    if (item.href === rel) return item.label;
    const child = item.children?.find((c) => c.href === rel);
    if (child) return `${item.label} — ${child.label}`;
  }
  return "Weekly Reports";
}

// ─── Daily Report hrefs + titles ────────────────────────────────────────────

/** Build an absolute Daily Report href from a property, snapshot month and relative path. */
export function dailyHref(
  property: string,
  month: string,
  rel: string,
): string {
  const base = `/daily/${property}/${month}`;
  return rel ? `${base}/${rel}` : base;
}

/** Human title for a Daily Report section, given the path relative to the month root. */
export function dailySectionTitle(rel: string): string {
  return (
    DAILY_NAV.find((item) => item.href === rel)?.label ?? "Occupancy Pick-Up"
  );
}

// ─── QR Codes titles ────────────────────────────────────────────────────────

/** Human title for a QR Codes page, derived from the absolute pathname. */
export function qrSectionTitle(pathname: string): string {
  if (pathname === "/qr/new") return "Create QR Code";
  if (pathname.startsWith("/qr/") && pathname !== "/qr") return "QR Code";
  return "QR Codes";
}

// ─── Marketing Analytics titles ─────────────────────────────────────────────

/** Human title for a Marketing Analytics page, derived from the pathname. */
export function analyticsSectionTitle(pathname: string): string {
  const base = pathname.split("?")[0] ?? pathname;
  const exact = ANALYTICS_NAV.find((i) => i.href === base);
  if (exact) return exact.label;
  const sub = ANALYTICS_NAV.find(
    (i) => i.href !== "/analytics" && base.startsWith(`${i.href}/`),
  );
  return sub?.label ?? "Marketing Analytics";
}

// ─── Marketing OS titles ────────────────────────────────────────────────────

/** Human title for a Marketing OS page, derived from the absolute pathname. */
export function mosSectionTitle(pathname: string): string {
  const exact = MOS_NAV.find((i) => i.href === pathname);
  if (exact) return exact.label;
  const sub = MOS_NAV.find(
    (i) => i.href !== "/marketing-os" && pathname.startsWith(`${i.href}/`),
  );
  return sub?.label ?? "Marketing Project Board";
}
