import {
  MOS_DATA,
  type MosApprovalStatus,
  type MosApprovalType,
} from "@/lib/marketing-os/data";
import { cn } from "@/lib/utils";

const MON = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];
function fmtDate(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d} ${MON[Number(m) - 1] ?? m}`;
}

const TYPE_CLASS: Record<MosApprovalType, string> = {
  Creative: "bg-brand-teal/15 text-brand-teal",
  Budget: "bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]",
  Copy: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  Vendor: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
};

const STATUS_CLASS: Record<MosApprovalStatus, string> = {
  Pending: "bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]",
  Approved: "bg-variance-positive/10 text-variance-positive",
  "Changes requested": "bg-variance-negative/10 text-variance-negative",
};

// Action-needed first, resolved last.
const STATUS_ORDER: MosApprovalStatus[] = [
  "Pending",
  "Changes requested",
  "Approved",
];

function Chip({ label, className }: { label: string; className: string }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2 py-0.5 text-[11px] font-medium",
        className,
      )}
    >
      {label}
    </span>
  );
}

/** Approval Center — creative / budget / copy / vendor sign-offs, action-needed first. */
export function ApprovalsView() {
  const approvals = MOS_DATA.approvals;
  const rows = [...approvals].sort(
    (a, b) =>
      STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) ||
      a.submitted.localeCompare(b.submitted),
  );
  const counts = STATUS_ORDER.map((s) => ({
    status: s,
    n: approvals.filter((a) => a.status === s).length,
  }));

  return (
    <div className="space-y-5">
      {/* Summary chips by status */}
      <section className="flex flex-wrap items-center gap-2">
        {counts.map((c) => (
          <span
            key={c.status}
            className="inline-flex items-center gap-1.5 rounded-card border border-glass-border bg-glass-strong px-3 py-1.5 text-sm shadow-soft backdrop-blur"
          >
            <Chip label={c.status} className={STATUS_CLASS[c.status]} />
            <span className="font-semibold tabular-nums text-foreground">
              {c.n}
            </span>
          </span>
        ))}
      </section>

      {/* Approval queue */}
      <div className="rounded-card border border-glass-border bg-glass-strong p-5 shadow-soft backdrop-blur">
        <p className="text-sm font-semibold text-foreground">
          Approval queue{" "}
          <span className="text-muted-foreground">({approvals.length})</span>
        </p>
        <ul className="divide-glass-border/60 mt-3 divide-y">
          {rows.map((a, i) => (
            <li key={i} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium text-foreground">
                    {a.title}
                  </p>
                  <Chip label={a.type} className={TYPE_CLASS[a.type]} />
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {a.requestedBy} · submitted {fmtDate(a.submitted)}
                </p>
                {a.note ? (
                  <p className="mt-1 text-xs italic text-muted-foreground">
                    “{a.note}”
                  </p>
                ) : null}
              </div>
              <Chip label={a.status} className={STATUS_CLASS[a.status]} />
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
