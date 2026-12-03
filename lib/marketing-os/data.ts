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

// ── Budget ──────────────────────────────────────────────────────────────────

export interface MosBudgetRow {
  label: string;
  planned: number; // IDR
  spent: number; // IDR
}
export interface MosBudgetMonth {
  month: string;
  planned: number; // IDR
  spent: number; // IDR
}
export interface MosBudget {
  totalPlanned: number;
  totalSpent: number;
  byChannel: MosBudgetRow[];
  byUnit: MosBudgetRow[];
  byMonth: MosBudgetMonth[];
}

// ── Projects ────────────────────────────────────────────────────────────────

/** The marketing project pipeline — 11 stages, brief → closed. */
export const MOS_STAGES = [
  "Brief",
  "Concept",
  "Approval",
  "Design",
  "Copy",
  "Review",
  "Revisions",
  "Scheduling",
  "Live",
  "Reporting",
  "Closed",
] as const;
export type MosStage = (typeof MOS_STAGES)[number];

export type MosPriority = "High" | "Medium" | "Low";
export type MosStatus = "On track" | "At risk" | "Blocked" | "Done";

export interface MosProject {
  name: string;
  unit: string;
  owner: string;
  priority: MosPriority;
  stage: MosStage;
  status: MosStatus;
  progress: number; // 0-100
  due: string; // YYYY-MM-DD
}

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

  /** Source: Meta Ads API + Google Ads API + finance. Figures in IDR. */
  budget: {
    totalPlanned: 260_000_000,
    totalSpent: 214_800_000,
    byChannel: [
      { label: "Meta Ads", planned: 90_000_000, spent: 82_400_000 },
      { label: "Google Ads", planned: 85_000_000, spent: 71_900_000 },
      { label: "Influencers", planned: 40_000_000, spent: 33_500_000 },
      { label: "Content / Production", planned: 25_000_000, spent: 16_200_000 },
      { label: "Events", planned: 20_000_000, spent: 10_800_000 },
    ],
    byUnit: [
      { label: "Hotels", planned: 120_000_000, spent: 101_200_000 },
      { label: "Restaurants", planned: 70_000_000, spent: 58_600_000 },
      { label: "Spa", planned: 45_000_000, spent: 38_900_000 },
      { label: "Wellness", planned: 25_000_000, spent: 16_100_000 },
    ],
    byMonth: [
      { month: "Jul", planned: 240_000_000, spent: 232_000_000 },
      { month: "Aug", planned: 250_000_000, spent: 241_000_000 },
      { month: "Sep", planned: 245_000_000, spent: 238_000_000 },
      { month: "Oct", planned: 255_000_000, spent: 249_000_000 },
      { month: "Nov", planned: 260_000_000, spent: 251_000_000 },
      { month: "Dec", planned: 260_000_000, spent: 214_800_000 },
    ],
  } as MosBudget,

  /** Source: project database (VPS DB). */
  projects: [
    {
      name: "NYE Gala Campaign — BKDS",
      unit: "Hotels",
      owner: "Agnes",
      priority: "High",
      stage: "Design",
      status: "On track",
      progress: 55,
      due: "2026-12-20",
    },
    {
      name: "Mudara Spa New Year Reset",
      unit: "Spa",
      owner: "Dewi",
      priority: "High",
      stage: "Live",
      status: "On track",
      progress: 80,
      due: "2026-12-10",
    },
    {
      name: "BKeto “Taste the Colors” Launch",
      unit: "Restaurants",
      owner: "Putu",
      priority: "Medium",
      stage: "Reporting",
      status: "Done",
      progress: 100,
      due: "2026-12-01",
    },
    {
      name: "Ubud Wellness Retreat Promo",
      unit: "Wellness",
      owner: "Kadek",
      priority: "Medium",
      stage: "Copy",
      status: "At risk",
      progress: 40,
      due: "2026-12-18",
    },
    {
      name: "Botanist Seasonal Menu Shoot",
      unit: "Restaurants",
      owner: "Wayan",
      priority: "Medium",
      stage: "Review",
      status: "On track",
      progress: 65,
      due: "2026-12-15",
    },
    {
      name: "Influencer Visit — Seminyak Dec",
      unit: "Hotels",
      owner: "Agnes",
      priority: "High",
      stage: "Scheduling",
      status: "On track",
      progress: 70,
      due: "2026-12-12",
    },
    {
      name: "Google Ads Q1 Restructure",
      unit: "Hotels",
      owner: "Made",
      priority: "High",
      stage: "Concept",
      status: "At risk",
      progress: 25,
      due: "2027-01-05",
    },
    {
      name: "Heiwa Spa Membership Drive",
      unit: "Spa",
      owner: "Dewi",
      priority: "Low",
      stage: "Brief",
      status: "On track",
      progress: 10,
      due: "2027-01-15",
    },
    {
      name: "Flying Bamboo Social Refresh",
      unit: "Spa",
      owner: "Kadek",
      priority: "Low",
      stage: "Design",
      status: "On track",
      progress: 45,
      due: "2026-12-22",
    },
    {
      name: "Hiiragi Omakase Campaign",
      unit: "Restaurants",
      owner: "Putu",
      priority: "High",
      stage: "Revisions",
      status: "Blocked",
      progress: 50,
      due: "2026-12-14",
    },
    {
      name: "BKV Village Brand Film",
      unit: "Hotels",
      owner: "Wayan",
      priority: "Medium",
      stage: "Concept",
      status: "On track",
      progress: 30,
      due: "2027-01-20",
    },
    {
      name: "Chinese New Year Teaser",
      unit: "Hotels",
      owner: "Agnes",
      priority: "High",
      stage: "Brief",
      status: "On track",
      progress: 15,
      due: "2027-01-10",
    },
    {
      name: "Email Newsletter — December",
      unit: "Hotels",
      owner: "Made",
      priority: "Low",
      stage: "Scheduling",
      status: "On track",
      progress: 85,
      due: "2026-12-08",
    },
    {
      name: "Spa × Hotel Bundle Promo",
      unit: "Spa",
      owner: "Dewi",
      priority: "Medium",
      stage: "Approval",
      status: "At risk",
      progress: 35,
      due: "2026-12-19",
    },
  ] as MosProject[],

  modules: MOS_MODULES,
} as const;
