import {
  BadgeCheck,
  Building2,
  CalendarRange,
  FolderKanban,
  Images,
  ListChecks,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

/**
 * Marketing OS — single sample DATA layer ("one data layer, many views").
 *
 * Everything the Marketing OS UI shows comes from this object. Each block notes
 * the real source it will eventually read from (the go-live plug-in points in
 * the project plan), so the views never change when data goes live — only these
 * blocks get swapped for live feeds. All figures here are realistic but
 * FICTIONAL placeholders until those feeds are connected.
 */

export interface MosKpi {
  key: string;
  label: string;
  value: string;
  sub?: string;
  /** Change vs last period, in %. Positive = up. null = not comparable yet. */
  deltaPct: number | null;
  tone?: "default" | "good" | "warn";
}

export interface MosHealth {
  marketingHealthPct: number; // 0-100 composite
  budgetPacingPct: number; // spent / planned to-date
  onTrackPct: number; // projects on schedule
  activeProjects: number;
  overdue: number;
  dueThisWeek: number;
  pendingApprovals: number;
}

export interface MosModule {
  /** Matches the /marketing-os/[view] route segment ("" = Home). */
  view: string;
  label: string;
  href: string;
  icon: LucideIcon;
  blurb: string;
  /** Go-live plug-in point: the real source this view will read from. */
  source: string;
}

/** The sub-views beyond Home (each becomes a /marketing-os/<view> page). */
export const MOS_MODULES: MosModule[] = [
  {
    view: "calendar",
    label: "Marketing Calendar",
    href: "/marketing-os/calendar",
    icon: CalendarRange,
    blurb:
      "Content, campaigns, events, influencer visits, holidays and deadlines on one timeline.",
    source: "Content calendar / scheduler",
  },
  {
    view: "projects",
    label: "Project Database",
    href: "/marketing-os/projects",
    icon: FolderKanban,
    blurb:
      "The master list — an 11-stage pipeline with owners, priority, status and progress.",
    source: "Project database (VPS DB)",
  },
  {
    view: "deadlines",
    label: "Deadlines & Follow-ups",
    href: "/marketing-os/deadlines",
    icon: ListChecks,
    blurb:
      "Overdue, due tomorrow, due this week, and what's waiting on someone.",
    source: "Derived from project deadlines + task states",
  },
  {
    view: "workload",
    label: "Team Workload",
    href: "/marketing-os/workload",
    icon: Users,
    blurb: "Who's loaded and who has capacity across the marketing team.",
    source: "Team roster + task assignments",
  },
  {
    view: "budget",
    label: "Budget Dashboard",
    href: "/marketing-os/budget",
    icon: Wallet,
    blurb: "Planned vs spent by channel, by unit and by month.",
    source: "Meta Ads API + Google Ads API + finance",
  },
  {
    view: "content",
    label: "Content Pipeline",
    href: "/marketing-os/content",
    icon: Images,
    blurb:
      "A Kanban board from idea → in progress → review → scheduled → published.",
    source: "Content calendar / scheduler",
  },
  {
    view: "approvals",
    label: "Approval Center",
    href: "/marketing-os/approvals",
    icon: BadgeCheck,
    blurb: "Creative, budget, copy and vendor approvals waiting on a decision.",
    source: "Approval service / forms",
  },
  {
    view: "units",
    label: "Business Units",
    href: "/marketing-os/units",
    icon: Building2,
    blurb: "Per-unit performance for Hotels, Restaurants, Spa and Wellness.",
    source: "VHP revenue + bookings per unit group",
  },
  {
    view: "assets",
    label: "Asset Library",
    href: "/marketing-os/assets",
    icon: Images,
    blurb: "Shared creative, logos, photography and templates at a glance.",
    source: "DAM / asset store",
  },
];

export const MOS_DATA = {
  asOf: "December 2026",
  status: "Interactive prototype — sample data",

  /** Source: Ads dashboards + VHP revenue export. */
  kpis: [
    {
      key: "spend",
      label: "Marketing Spend (MTD)",
      value: "Rp 214.8M",
      sub: "of Rp 260.0M planned",
      deltaPct: 8.2,
      tone: "default",
    },
    {
      key: "revenue",
      label: "Attributed Revenue",
      value: "Rp 1.42B",
      sub: "ads-tracked",
      deltaPct: 12.4,
      tone: "good",
    },
    {
      key: "roas",
      label: "Blended ROAS",
      value: "6.6×",
      sub: "every Rp 1 → Rp 6.60",
      deltaPct: 4.1,
      tone: "good",
    },
    {
      key: "projects",
      label: "Active Projects",
      value: "23",
      sub: "across 4 unit groups",
      deltaPct: null,
    },
  ] as MosKpi[],

  /** Source: derived from projects + budget + approvals. */
  health: {
    marketingHealthPct: 82,
    budgetPacingPct: 83,
    onTrackPct: 78,
    activeProjects: 23,
    overdue: 3,
    dueThisWeek: 7,
    pendingApprovals: 5,
  } as MosHealth,

  modules: MOS_MODULES,
} as const;
