/**
 * Partnerships — pure helpers shared by the Partnerships UI, its server actions
 * and tests. No DB and no React here. Dates are plain "YYYY-MM-DD" strings so the
 * module stays timezone-safe and unit-testable (today is always passed in).
 *
 * A Partnership is the RELATIONSHIP record for an external collaboration
 * (influencer, media/PR, brand, vendor, venue, travel trade, community). Its
 * validity window drives the renewal alerts on the page; the signed agreement and
 * supporting files are PartnershipAttachments.
 */

import type {
  PartnershipStatus,
  PartnershipType,
} from "@prisma/client";
import { isValidYmd } from "@/lib/marketing-os/calendar";
import { cleanUnits } from "@/lib/marketing-os/projects";

export type { PartnershipStatus, PartnershipType };

export interface ChipMeta<T> {
  value: T;
  label: string;
  /** Tailwind classes for the chip / legend swatch. */
  chip: string;
}

// ── Type + status metadata ───────────────────────────────────────────────────

export const PARTNERSHIP_TYPES: PartnershipType[] = [
  "INFLUENCER",
  "MEDIA_PR",
  "BRAND",
  "VENDOR",
  "VENUE_EVENT",
  "TRAVEL_TRADE",
  "COMMUNITY",
  "OTHER",
];

export const PARTNERSHIP_TYPE_META: ChipMeta<PartnershipType>[] = [
  {
    value: "INFLUENCER",
    label: "Influencer / KOL",
    chip: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  },
  {
    value: "MEDIA_PR",
    label: "Media / PR",
    chip: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  },
  {
    value: "BRAND",
    label: "Brand / Local biz",
    chip: "bg-brand-teal/15 text-brand-teal",
  },
  {
    value: "VENDOR",
    label: "Vendor / Supplier",
    chip: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  },
  {
    value: "VENUE_EVENT",
    label: "Venue / Sponsorship",
    chip: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  },
  {
    value: "TRAVEL_TRADE",
    label: "Travel trade",
    chip: "bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]",
  },
  {
    value: "COMMUNITY",
    label: "Community",
    chip: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  },
  {
    value: "OTHER",
    label: "Other",
    chip: "bg-secondary text-muted-foreground",
  },
];

const TYPE_BY_VALUE = new Map(PARTNERSHIP_TYPE_META.map((m) => [m.value, m]));
export function partnershipTypeMeta(
  t: PartnershipType,
): ChipMeta<PartnershipType> {
  return TYPE_BY_VALUE.get(t) ?? PARTNERSHIP_TYPE_META[7]!; // Other
}

export const PARTNERSHIP_STATUSES: PartnershipStatus[] = [
  "DRAFT",
  "ACTIVE",
  "ON_HOLD",
  "ENDED",
];

export const PARTNERSHIP_STATUS_META: ChipMeta<PartnershipStatus>[] = [
  {
    value: "DRAFT",
    label: "Draft",
    chip: "bg-secondary text-muted-foreground",
  },
  {
    value: "ACTIVE",
    label: "Active",
    chip: "bg-variance-positive/10 text-variance-positive",
  },
  {
    value: "ON_HOLD",
    label: "On hold",
    chip: "bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]",
  },
  {
    value: "ENDED",
    label: "Ended",
    chip: "bg-muted text-muted-foreground",
  },
];

const STATUS_BY_VALUE = new Map(
  PARTNERSHIP_STATUS_META.map((m) => [m.value, m]),
);
export function partnershipStatusMeta(
  s: PartnershipStatus,
): ChipMeta<PartnershipStatus> {
  return STATUS_BY_VALUE.get(s) ?? PARTNERSHIP_STATUS_META[0]!;
}

function resolveType(raw: unknown): PartnershipType {
  const s = String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s/&-]+/g, "_");
  return (PARTNERSHIP_TYPES as string[]).includes(s)
    ? (s as PartnershipType)
    : "OTHER";
}

function resolveStatus(raw: unknown): PartnershipStatus {
  const s = String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  return (PARTNERSHIP_STATUSES as string[]).includes(s)
    ? (s as PartnershipStatus)
    : "ACTIVE";
}

// ── Row + draft shapes ───────────────────────────────────────────────────────

export interface PartnershipAttachmentRow {
  id: string;
  isAgreement: boolean;
  kind: "FILE" | "LINK";
  url: string;
  name: string;
  mime: string | null;
  uploadedBy: string | null;
  createdAt: string; // YYYY-MM-DD
}

export interface PartnershipRow {
  id: string;
  partnerName: string;
  title: string;
  type: PartnershipType;
  status: PartnershipStatus;
  units: string[];
  /** User ids of the assigned team. */
  assigneeIds: string[];
  /** Resolved assigned-team member names (set by the DB layer). */
  assignees: string[];
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  link: string | null;
  description: string | null;
  validFrom: string | null; // YYYY-MM-DD
  validUntil: string | null; // YYYY-MM-DD
  createdAt: string; // YYYY-MM-DD
  /** The signed agreement / MOU (latest), if uploaded. */
  agreement: PartnershipAttachmentRow | null;
  /** General supporting files / links (non-agreement). */
  files: PartnershipAttachmentRow[];
}

export interface PartnershipDraft {
  partnerName: string;
  title: string;
  type: PartnershipType;
  status: PartnershipStatus;
  units: string[];
  assigneeIds: string[];
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  link: string | null;
  description: string | null;
  validFrom: string | null;
  validUntil: string | null;
}

const txt = (v: unknown): string => String(v ?? "").trim();
const str = (v: unknown): string | null => txt(v) || null;
const ymd = (v: unknown): string | null => {
  const s = txt(v);
  return s && isValidYmd(s) ? s : null;
};

/** Validate + clean one partnership draft; null when unusable (no partner name). */
export function normalizePartnershipDraft(raw: {
  partnerName?: unknown;
  title?: unknown;
  type?: unknown;
  status?: unknown;
  unit?: unknown;
  units?: unknown;
  assigneeIds?: unknown;
  contactName?: unknown;
  contactEmail?: unknown;
  contactPhone?: unknown;
  link?: unknown;
  description?: unknown;
  validFrom?: unknown;
  validUntil?: unknown;
}): PartnershipDraft | null {
  const partnerName = txt(raw.partnerName);
  if (!partnerName) return null;
  // A title is handy but not essential — fall back to the partner name.
  const title = txt(raw.title) || partnerName;
  const validFrom = ymd(raw.validFrom);
  let validUntil = ymd(raw.validUntil);
  // Drop an end that is before the start (keeps the validity badge sensible).
  if (validFrom && validUntil && validUntil < validFrom) validUntil = null;
  return {
    partnerName,
    title,
    type: resolveType(raw.type),
    status: resolveStatus(raw.status),
    units: cleanUnits(raw.units, raw.unit),
    assigneeIds: Array.isArray(raw.assigneeIds)
      ? raw.assigneeIds.filter((x): x is string => typeof x === "string")
      : [],
    contactName: str(raw.contactName),
    contactEmail: str(raw.contactEmail),
    contactPhone: str(raw.contactPhone),
    link: str(raw.link),
    description: str(raw.description),
    validFrom,
    validUntil,
  };
}

// ── Validity badge (computed from the dates, not stored) ──────────────────────

export type ValidityKey =
  | "none"
  | "upcoming"
  | "active"
  | "expiring"
  | "expired";

export interface ValidityBadge {
  key: ValidityKey;
  label: string;
  chip: string;
  /** Whole days until validUntil (negative = already past); null when no end. */
  daysLeft: number | null;
}

const VALIDITY_CHIP: Record<ValidityKey, string> = {
  none: "bg-secondary text-muted-foreground",
  upcoming: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  active: "bg-variance-positive/10 text-variance-positive",
  expiring: "bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]",
  expired: "bg-variance-negative/10 text-variance-negative",
};

function utc(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

/** Whole days from `from` to `to` (negative = `to` is in the past). */
export function daysBetween(fromISO: string, toISO: string): number {
  return Math.round((utc(toISO) - utc(fromISO)) / 86_400_000);
}

/**
 * The validity badge for a partnership, relative to `today`. Agreements within
 * `soonDays` of expiry are "expiring" (the renewal-alert window).
 */
export function validityBadge(
  p: { validFrom: string | null; validUntil: string | null },
  today: string,
  soonDays = 30,
): ValidityBadge {
  const { validFrom, validUntil } = p;
  if (validFrom && validFrom > today) {
    return {
      key: "upcoming",
      label: "Upcoming",
      chip: VALIDITY_CHIP.upcoming,
      daysLeft: validUntil ? daysBetween(today, validUntil) : null,
    };
  }
  if (!validUntil) {
    // No end date: ongoing if it has started, otherwise untracked.
    if (validFrom)
      return {
        key: "active",
        label: "Ongoing",
        chip: VALIDITY_CHIP.active,
        daysLeft: null,
      };
    return { key: "none", label: "No dates", chip: VALIDITY_CHIP.none, daysLeft: null };
  }
  const daysLeft = daysBetween(today, validUntil);
  if (daysLeft < 0)
    return {
      key: "expired",
      label: "Expired",
      chip: VALIDITY_CHIP.expired,
      daysLeft,
    };
  if (daysLeft <= soonDays)
    return {
      key: "expiring",
      label: daysLeft === 0 ? "Expires today" : `Expires in ${daysLeft}d`,
      chip: VALIDITY_CHIP.expiring,
      daysLeft,
    };
  return {
    key: "active",
    label: "Active",
    chip: VALIDITY_CHIP.active,
    daysLeft,
  };
}

// ── Filtering, facets, ordering ──────────────────────────────────────────────

export interface PartnershipFilters {
  type: string; // "ALL" or a PartnershipType
  unit: string; // "ALL" or a unit name
  status: string; // "ALL" or a PartnershipStatus
  assignee: string; // "ALL" or a team member name
  q: string; // free-text search (partner, title, description)
}

export const DEFAULT_PARTNERSHIP_FILTERS: PartnershipFilters = {
  type: "ALL",
  unit: "ALL",
  status: "ALL",
  assignee: "ALL",
  q: "",
};

export function matchesPartnership(
  p: PartnershipRow,
  f: PartnershipFilters,
): boolean {
  if (f.type !== "ALL" && p.type !== f.type) return false;
  if (f.status !== "ALL" && p.status !== f.status) return false;
  if (f.unit !== "ALL" && !p.units.includes(f.unit)) return false;
  if (f.assignee !== "ALL" && !p.assignees.includes(f.assignee)) return false;
  const q = f.q.trim().toLowerCase();
  if (q) {
    const hay =
      `${p.partnerName} ${p.title} ${p.description ?? ""}`.toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

/** Distinct, sorted, non-empty strings. */
function distinct(values: (string | null | undefined)[]): string[] {
  return Array.from(
    new Set(values.filter((v): v is string => !!v && v.trim() !== "")),
  ).sort((a, b) => a.localeCompare(b));
}

export interface PartnershipView {
  items: PartnershipRow[];
  units: string[];
  assignees: string[];
  counts: {
    total: number;
    active: number;
    expiring: number;
    expired: number;
    missingAgreement: number;
  };
  /** Expiring-soon or already-expired partnerships, soonest first (alert strip). */
  alerts: PartnershipRow[];
}

/** Soonest-expiry first (undated last), then by partner name. */
export function byExpiry(today: string) {
  return (a: PartnershipRow, b: PartnershipRow): number => {
    const ba = validityBadge(a, today).daysLeft;
    const bb = validityBadge(b, today).daysLeft;
    const an = ba == null ? Infinity : ba;
    const bn = bb == null ? Infinity : bb;
    if (an !== bn) return an - bn;
    return a.partnerName.localeCompare(b.partnerName);
  };
}

/**
 * Derive the whole Partnerships view: facets from ALL rows (stable dropdowns),
 * the filtered + expiry-sorted list, headline counts and the renewal alerts.
 */
export function buildPartnershipView(
  rows: PartnershipRow[],
  today: string,
  filters: Partial<PartnershipFilters> = {},
  soonDays = 30,
): PartnershipView {
  const f: PartnershipFilters = { ...DEFAULT_PARTNERSHIP_FILTERS, ...filters };
  const units = distinct(rows.flatMap((p) => p.units));
  const assignees = distinct(rows.flatMap((p) => p.assignees));

  const items = rows.filter((p) => matchesPartnership(p, f)).sort(byExpiry(today));

  // Counts + alerts are over the whole dataset (not the active filter), so the
  // headline numbers and renewal strip stay stable while you filter the list.
  let active = 0;
  let expiring = 0;
  let expired = 0;
  let missingAgreement = 0;
  const alerts: PartnershipRow[] = [];
  for (const p of rows) {
    const b = validityBadge(p, today, soonDays);
    if (b.key === "active" || b.key === "upcoming") active += 1;
    if (b.key === "expiring") expiring += 1;
    if (b.key === "expired") expired += 1;
    if (!p.agreement && p.status !== "DRAFT" && p.status !== "ENDED")
      missingAgreement += 1;
    if ((b.key === "expiring" || b.key === "expired") && p.status !== "ENDED")
      alerts.push(p);
  }
  alerts.sort(byExpiry(today));

  return {
    items,
    units,
    assignees,
    counts: { total: rows.length, active, expiring, expired, missingAgreement },
    alerts,
  };
}

/** Comma-joined units label (falls back to an em dash). */
export function unitsLabel(p: { units: string[] }): string {
  return p.units.join(", ") || "—";
}
