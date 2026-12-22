import {
  BadgeCheck,
  Building2,
  CalendarRange,
  FolderKanban,
  Handshake,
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
    view: "partnerships",
    label: "Partnership",
    href: "/marketing-os/partnerships",
    icon: Handshake,
    blurb:
      "Live partnerships — influencers, media, brands, vendors and venues — with agreements and validity.",
    source: "Partnership register (VPS DB)",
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

// ── Calendar ────────────────────────────────────────────────────────────────

export type MosEventType =
  "Content" | "Campaign" | "Event" | "Influencer" | "Holiday" | "Deadline";

export interface MosEvent {
  date: string; // YYYY-MM-DD
  title: string;
  type: MosEventType;
  unit?: string;
}

// ── Deadlines & follow-ups ──────────────────────────────────────────────────

export interface MosDeadline {
  task: string;
  project: string;
  owner: string;
  due: string; // YYYY-MM-DD
}

export interface MosFollowup {
  item: string;
  owner: string;
  waitingOn: string;
  since: string; // YYYY-MM-DD
}

// ── Content pipeline (Kanban) ───────────────────────────────────────────────

export const MOS_CONTENT_STAGES = [
  "Idea",
  "In Progress",
  "Review",
  "Scheduled",
  "Published",
] as const;
export type MosContentStage = (typeof MOS_CONTENT_STAGES)[number];
export type MosPlatform =
  "Instagram" | "Facebook" | "TikTok" | "YouTube" | "Blog";

export interface MosContent {
  title: string;
  platform: MosPlatform;
  unit: string;
  owner: string;
  stage: MosContentStage;
}

// ── Approvals ───────────────────────────────────────────────────────────────

export type MosApprovalType = "Creative" | "Budget" | "Copy" | "Vendor";
export type MosApprovalStatus = "Pending" | "Approved" | "Changes requested";

export interface MosApproval {
  title: string;
  type: MosApprovalType;
  requestedBy: string;
  submitted: string; // YYYY-MM-DD
  status: MosApprovalStatus;
  note?: string;
}

// ── Team workload ─────────────────────────────────────────────────────────────

export interface MosWorkloadMember {
  name: string;
  role: string;
  activeProjects: number;
  openTasks: number;
  /** Utilisation of available capacity this month; >100 = over capacity. */
  capacityPct: number;
  focus: string;
}

// ── Business units ────────────────────────────────────────────────────────────

export interface MosUnitPerf {
  unit: string;
  revenue: number; // IDR, this month
  target: number; // IDR, monthly target
  bookings: number;
  spend: number; // marketing spend, IDR
  /** Unit revenue per Rp 1 of marketing spend. */
  roas: number;
}

// ── Asset library ─────────────────────────────────────────────────────────────

export type MosAssetKind = "Image" | "Video" | "PDF" | "Template";

export interface MosAssetCategory {
  name: string;
  count: number;
  sizeLabel: string;
  updated: string; // YYYY-MM-DD
}

export interface MosAssetItem {
  name: string;
  category: string;
  unit: string;
  kind: MosAssetKind;
  added: string; // YYYY-MM-DD
}

export const MOS_DATA = {
  asOf: "December 2026",
  /** Fixed "today" so derived buckets stay stable over time. */
  asOfDate: "2026-12-08",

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

  /** Source: content calendar / scheduler. */
  calendar: [
    {
      date: "2026-12-01",
      title: "BKeto “Taste the Colors” launch",
      type: "Campaign",
      unit: "Restaurants",
    },
    {
      date: "2026-12-02",
      title: "Holiday gift-guide post",
      type: "Content",
      unit: "Hotels",
    },
    {
      date: "2026-12-05",
      title: "Influencer visit — @baligram",
      type: "Influencer",
      unit: "Hotels",
    },
    {
      date: "2026-12-06",
      title: "December newsletter send",
      type: "Deadline",
      unit: "Hotels",
    },
    {
      date: "2026-12-08",
      title: "Mudara NY Reset goes live",
      type: "Campaign",
      unit: "Spa",
    },
    {
      date: "2026-12-10",
      title: "Reel — Flying Bamboo ritual",
      type: "Content",
      unit: "Spa",
    },
    {
      date: "2026-12-12",
      title: "Seminyak influencer shoot",
      type: "Event",
      unit: "Hotels",
    },
    {
      date: "2026-12-14",
      title: "Hiiragi Omakase assets due",
      type: "Deadline",
      unit: "Restaurants",
    },
    {
      date: "2026-12-15",
      title: "Botanist seasonal menu shoot",
      type: "Event",
      unit: "Restaurants",
    },
    {
      date: "2026-12-18",
      title: "Wellness retreat promo copy due",
      type: "Deadline",
      unit: "Wellness",
    },
    {
      date: "2026-12-20",
      title: "NYE Gala campaign assets due",
      type: "Deadline",
      unit: "Hotels",
    },
    { date: "2026-12-24", title: "Christmas Eve", type: "Holiday" },
    { date: "2026-12-25", title: "Christmas Day", type: "Holiday" },
    {
      date: "2026-12-26",
      title: "Boxing Day promo post",
      type: "Content",
      unit: "Hotels",
    },
    {
      date: "2026-12-28",
      title: "NYE countdown teaser",
      type: "Campaign",
      unit: "Hotels",
    },
    {
      date: "2026-12-31",
      title: "New Year’s Eve Gala",
      type: "Event",
      unit: "Hotels",
    },
  ] as MosEvent[],

  /** Source: derived from project deadlines + task states. */
  deadlines: [
    {
      task: "Approve NYE Gala key visual",
      project: "NYE Gala Campaign — BKDS",
      owner: "Agnes",
      due: "2026-12-05",
    },
    {
      task: "Send December newsletter",
      project: "Email Newsletter — December",
      owner: "Made",
      due: "2026-12-06",
    },
    {
      task: "Finalise Omakase shot list",
      project: "Hiiragi Omakase Campaign",
      owner: "Putu",
      due: "2026-12-07",
    },
    {
      task: "Publish Mudara NY Reset",
      project: "Mudara Spa New Year Reset",
      owner: "Dewi",
      due: "2026-12-08",
    },
    {
      task: "Confirm influencer itinerary",
      project: "Influencer Visit — Seminyak Dec",
      owner: "Agnes",
      due: "2026-12-09",
    },
    {
      task: "Shoot Botanist seasonal menu",
      project: "Botanist Seasonal Menu Shoot",
      owner: "Wayan",
      due: "2026-12-12",
    },
    {
      task: "Deliver Omakase assets",
      project: "Hiiragi Omakase Campaign",
      owner: "Putu",
      due: "2026-12-14",
    },
    {
      task: "Copy for wellness retreat promo",
      project: "Ubud Wellness Retreat Promo",
      owner: "Kadek",
      due: "2026-12-18",
    },
    {
      task: "NYE Gala assets to print",
      project: "NYE Gala Campaign — BKDS",
      owner: "Agnes",
      due: "2026-12-20",
    },
    {
      task: "Kick off Chinese New Year teaser",
      project: "Chinese New Year Teaser",
      owner: "Agnes",
      due: "2027-01-10",
    },
  ] as MosDeadline[],

  /** Source: project / task states — items blocked on someone else. */
  followups: [
    {
      item: "Finance sign-off — NYE Gala budget",
      owner: "Agnes",
      waitingOn: "Finance",
      since: "2026-12-04",
    },
    {
      item: "Vendor quote — gala AV & staging",
      owner: "Made",
      waitingOn: "Vendor",
      since: "2026-12-05",
    },
    {
      item: "Legal review — influencer contract",
      owner: "Dewi",
      waitingOn: "Legal",
      since: "2026-12-06",
    },
  ] as MosFollowup[],

  /** Source: content calendar / scheduler. */
  content: [
    {
      title: "NYE countdown Reel series",
      platform: "Instagram",
      unit: "Hotels",
      owner: "Agnes",
      stage: "Idea",
    },
    {
      title: "Spa winter ritual carousel",
      platform: "Instagram",
      unit: "Spa",
      owner: "Dewi",
      stage: "Idea",
    },
    {
      title: "Chef's table teaser",
      platform: "TikTok",
      unit: "Restaurants",
      owner: "Putu",
      stage: "Idea",
    },
    {
      title: "Taste the Colors photo set",
      platform: "Instagram",
      unit: "Restaurants",
      owner: "Wayan",
      stage: "In Progress",
    },
    {
      title: "Mudara NY Reset promo video",
      platform: "YouTube",
      unit: "Spa",
      owner: "Dewi",
      stage: "In Progress",
    },
    {
      title: "Holiday gift-guide blog",
      platform: "Blog",
      unit: "Hotels",
      owner: "Made",
      stage: "In Progress",
    },
    {
      title: "Seminyak sunset Reel",
      platform: "Instagram",
      unit: "Hotels",
      owner: "Agnes",
      stage: "Review",
    },
    {
      title: "Flying Bamboo ritual Short",
      platform: "YouTube",
      unit: "Spa",
      owner: "Kadek",
      stage: "Review",
    },
    {
      title: "December newsletter",
      platform: "Blog",
      unit: "Hotels",
      owner: "Made",
      stage: "Scheduled",
    },
    {
      title: "Boxing Day promo post",
      platform: "Facebook",
      unit: "Hotels",
      owner: "Agnes",
      stage: "Scheduled",
    },
    {
      title: "Botanist menu reveal",
      platform: "Instagram",
      unit: "Restaurants",
      owner: "Wayan",
      stage: "Scheduled",
    },
    {
      title: "Taste the Colors launch post",
      platform: "Instagram",
      unit: "Restaurants",
      owner: "Putu",
      stage: "Published",
    },
    {
      title: "Mudara spa feature",
      platform: "Facebook",
      unit: "Spa",
      owner: "Dewi",
      stage: "Published",
    },
    {
      title: "Hiiragi omakase teaser",
      platform: "TikTok",
      unit: "Restaurants",
      owner: "Putu",
      stage: "Published",
    },
  ] as MosContent[],

  /** Source: approval service / forms. */
  approvals: [
    {
      title: "NYE Gala key visual v2",
      type: "Creative",
      requestedBy: "Agnes",
      submitted: "2026-12-05",
      status: "Pending",
    },
    {
      title: "December paid budget — Meta +15%",
      type: "Budget",
      requestedBy: "Made",
      submitted: "2026-12-04",
      status: "Pending",
      note: "Rp 12.0M increase",
    },
    {
      title: "Omakase campaign copy",
      type: "Copy",
      requestedBy: "Putu",
      submitted: "2026-12-06",
      status: "Changes requested",
    },
    {
      title: "Gala AV vendor — Soundworks",
      type: "Vendor",
      requestedBy: "Made",
      submitted: "2026-12-05",
      status: "Pending",
      note: "Rp 28.0M",
    },
    {
      title: "Spa retreat landing copy",
      type: "Copy",
      requestedBy: "Kadek",
      submitted: "2026-12-03",
      status: "Approved",
    },
    {
      title: "Botanist menu photography",
      type: "Creative",
      requestedBy: "Wayan",
      submitted: "2026-12-07",
      status: "Pending",
    },
    {
      title: "Influencer contract — @baligram",
      type: "Vendor",
      requestedBy: "Dewi",
      submitted: "2026-12-06",
      status: "Changes requested",
    },
  ] as MosApproval[],

  /** Source: team roster + task assignments. */
  workload: [
    {
      name: "Agnes",
      role: "Social & Content Lead",
      activeProjects: 5,
      openTasks: 11,
      capacityPct: 112,
      focus: "NYE Gala campaign",
    },
    {
      name: "Made",
      role: "Paid Media & Budget",
      activeProjects: 4,
      openTasks: 6,
      capacityPct: 96,
      focus: "December paid push",
    },
    {
      name: "Dewi",
      role: "Spa & Wellness Marketing",
      activeProjects: 3,
      openTasks: 8,
      capacityPct: 92,
      focus: "Mudara NY Reset",
    },
    {
      name: "Putu",
      role: "Restaurant Marketing",
      activeProjects: 3,
      openTasks: 7,
      capacityPct: 84,
      focus: "Omakase launch",
    },
    {
      name: "Wayan",
      role: "Content Producer",
      activeProjects: 2,
      openTasks: 5,
      capacityPct: 70,
      focus: "Taste the Colors shoot",
    },
    {
      name: "Kadek",
      role: "Designer",
      activeProjects: 2,
      openTasks: 4,
      capacityPct: 62,
      focus: "Gala key visual",
    },
  ] as MosWorkloadMember[],

  /** Source: VHP revenue + bookings per unit group. */
  units: [
    {
      unit: "Hotels",
      revenue: 4_820_000_000,
      target: 4_500_000_000,
      bookings: 612,
      spend: 180_000_000,
      roas: 26.8,
    },
    {
      unit: "Restaurants",
      revenue: 1_340_000_000,
      target: 1_500_000_000,
      bookings: 3180,
      spend: 52_000_000,
      roas: 25.8,
    },
    {
      unit: "Spa & Wellness",
      revenue: 690_000_000,
      target: 620_000_000,
      bookings: 1420,
      spend: 28_000_000,
      roas: 24.6,
    },
  ] as MosUnitPerf[],

  /** Source: DAM / asset store — catalogue by category. */
  assetCategories: [
    {
      name: "Photography",
      count: 1280,
      sizeLabel: "18.4 GB",
      updated: "2026-12-03",
    },
    { name: "Video", count: 214, sizeLabel: "62.1 GB", updated: "2026-12-02" },
    {
      name: "Campaign Kits",
      count: 32,
      sizeLabel: "4.6 GB",
      updated: "2026-12-04",
    },
    {
      name: "Templates",
      count: 148,
      sizeLabel: "1.2 GB",
      updated: "2026-12-01",
    },
    {
      name: "Logos & Brand",
      count: 96,
      sizeLabel: "0.8 GB",
      updated: "2026-11-20",
    },
  ] as MosAssetCategory[],

  /** Source: DAM / asset store — most recent uploads. */
  assets: [
    {
      name: "NYE Gala key visual v2",
      category: "Campaign Kits",
      unit: "Hotels",
      kind: "Image",
      added: "2026-12-04",
    },
    {
      name: "Mudara NY Reset promo",
      category: "Video",
      unit: "Spa",
      kind: "Video",
      added: "2026-12-03",
    },
    {
      name: "Taste the Colors photo set",
      category: "Photography",
      unit: "Restaurants",
      kind: "Image",
      added: "2026-12-03",
    },
    {
      name: "December newsletter template",
      category: "Templates",
      unit: "Hotels",
      kind: "Template",
      added: "2026-12-01",
    },
    {
      name: "Botanist menu photography",
      category: "Photography",
      unit: "Restaurants",
      kind: "Image",
      added: "2026-12-01",
    },
    {
      name: "Omakase campaign deck",
      category: "Campaign Kits",
      unit: "Restaurants",
      kind: "PDF",
      added: "2026-11-29",
    },
  ] as MosAssetItem[],

  modules: MOS_MODULES,
} as const;
