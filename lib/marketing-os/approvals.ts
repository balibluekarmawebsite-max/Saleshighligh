/**
 * Approval Center — pure model + helpers for the sign-off queue.
 *
 * Anyone with Marketing OS access can submit a request; only an ADMIN records
 * the decision (approve / request changes / reject) with an audit trail. Status
 * / type are app-level keys so the queue, the DB and the UI agree. Pure and
 * unit-tested.
 */

export type ApprovalStatusKey =
  "PENDING" | "CHANGES_REQUESTED" | "APPROVED" | "REJECTED";

export interface StatusDef {
  key: ApprovalStatusKey;
  label: string;
  chip: string;
}

export const APPROVAL_STATUSES: StatusDef[] = [
  {
    key: "PENDING",
    label: "Pending",
    chip: "bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]",
  },
  {
    key: "CHANGES_REQUESTED",
    label: "Changes requested",
    chip: "bg-variance-negative/10 text-variance-negative",
  },
  {
    key: "APPROVED",
    label: "Approved",
    chip: "bg-variance-positive/10 text-variance-positive",
  },
  {
    key: "REJECTED",
    label: "Rejected",
    chip: "bg-secondary text-muted-foreground line-through",
  },
];

export interface TypeDef {
  key: string;
  label: string;
  chip: string;
}

export const APPROVAL_TYPES: TypeDef[] = [
  {
    key: "Creative",
    label: "Creative",
    chip: "bg-brand-teal/15 text-brand-teal",
  },
  {
    key: "Budget",
    label: "Budget",
    chip: "bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]",
  },
  {
    key: "Copy",
    label: "Copy",
    chip: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  },
  {
    key: "Vendor",
    label: "Vendor",
    chip: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  },
  { key: "Other", label: "Other", chip: "bg-secondary text-muted-foreground" },
];

const STATUS_BY_KEY = new Map(APPROVAL_STATUSES.map((s) => [s.key, s]));
const STATUS_ORDER = new Map(APPROVAL_STATUSES.map((s, i) => [s.key, i]));
const TYPE_BY_KEY = new Map(APPROVAL_TYPES.map((t) => [t.key, t]));

export function statusMeta(key: string): StatusDef {
  return STATUS_BY_KEY.get(key as ApprovalStatusKey) ?? APPROVAL_STATUSES[0]!;
}
export function typeMeta(key: string): TypeDef {
  return TYPE_BY_KEY.get(key) ?? APPROVAL_TYPES[APPROVAL_TYPES.length - 1]!;
}

/** Map free text to a type key (defaults to Other). */
export function resolveType(raw: string): string {
  const s = raw.trim().toLowerCase();
  const exact = APPROVAL_TYPES.find((t) => t.key.toLowerCase() === s);
  if (exact) return exact.key;
  if (/budget|spend|cost|paid|rp\b/.test(s)) return "Budget";
  if (/vendor|supplier|contract|quote/.test(s)) return "Vendor";
  if (/copy|caption|text|wording|script/.test(s)) return "Copy";
  if (/creative|design|visual|photo|video|artwork|key visual/.test(s))
    return "Creative";
  return "Other";
}

export type Decision = "approve" | "changes" | "reject";

export function decisionToStatus(d: Decision): ApprovalStatusKey {
  return d === "approve"
    ? "APPROVED"
    : d === "changes"
      ? "CHANGES_REQUESTED"
      : "REJECTED";
}

/** Still waiting on a decision (actionable by an approver). */
export function isActionable(status: string): boolean {
  return status === "PENDING" || status === "CHANGES_REQUESTED";
}

export interface ApprovalRow {
  id: string;
  title: string;
  type: string;
  submittedBy: string;
  unit: string | null;
  note: string | null;
  amount: number | null;
  link: string | null;
  dueDate: string | null; // YYYY-MM-DD
  status: ApprovalStatusKey;
  decidedBy: string | null;
  decidedAt: string | null; // ISO
  decisionNote: string | null;
  createdAt: string; // ISO
}

export interface ApprovalDraft {
  title: string;
  type: string;
  unit: string | null;
  note: string | null;
  amount: number | null;
  link: string | null;
  dueDate: string | null;
}

/** Action-needed first (Pending, Changes requested), resolved last; newest within. */
export function sortApprovals(rows: ApprovalRow[]): ApprovalRow[] {
  return [...rows].sort(
    (a, b) =>
      (STATUS_ORDER.get(a.status) ?? 99) - (STATUS_ORDER.get(b.status) ?? 99) ||
      b.createdAt.localeCompare(a.createdAt),
  );
}

export function countsByStatus(
  rows: ApprovalRow[],
): Record<ApprovalStatusKey, number> {
  const c: Record<ApprovalStatusKey, number> = {
    PENDING: 0,
    CHANGES_REQUESTED: 0,
    APPROVED: 0,
    REJECTED: 0,
  };
  for (const r of rows) c[r.status]++;
  return c;
}

export interface ApprovalFilters {
  status: string; // "ALL" or a status key
  type: string; // "ALL" or a type key
}

export function filterApprovals(
  rows: ApprovalRow[],
  f: Partial<ApprovalFilters>,
): ApprovalRow[] {
  return rows.filter(
    (r) =>
      (!f.status || f.status === "ALL" || r.status === f.status) &&
      (!f.type || f.type === "ALL" || r.type === f.type),
  );
}
