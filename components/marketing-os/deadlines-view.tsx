import { MOS_DATA, type MosDeadline } from "@/lib/marketing-os/data";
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
function utc(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}
/** Whole days from `from` to `to` (negative = in the past). */
function daysBetween(fromISO: string, toISO: string): number {
  return Math.round((utc(toISO) - utc(fromISO)) / 86_400_000);
}
function relative(days: number): string {
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Yesterday";
  return days < 0 ? `${-days} days ago` : `in ${days} days`;
}

type Row = MosDeadline & { days: number };

function DeadlineList({
  title,
  rows,
  tone,
}: {
  title: string;
  rows: Row[];
  tone: "over" | "soon" | "later";
}) {
  if (rows.length === 0) return null;
  const headTone =
    tone === "over" ? "text-variance-negative" : "text-foreground";
  return (
    <div className="rounded-card border border-glass-border bg-glass-strong p-5 shadow-soft backdrop-blur">
      <p className={cn("text-sm font-semibold", headTone)}>
        {title} <span className="text-muted-foreground">({rows.length})</span>
      </p>
      <ul className="divide-glass-border/60 mt-3 divide-y">
        {rows.map((r, i) => {
          const relTone =
            r.days < 0
              ? "bg-variance-negative/10 text-variance-negative"
              : r.days <= 1
                ? "bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]"
                : "bg-secondary text-muted-foreground";
          return (
            <li
              key={i}
              className="flex items-center justify-between gap-3 py-2.5"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  {r.task}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {r.project} · {r.owner}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2 text-xs">
                <span className="tabular-nums text-muted-foreground">
                  {fmtDate(r.due)}
                </span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 font-medium",
                    relTone,
                  )}
                >
                  {relative(r.days)}
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function DeadlinesView() {
  const asOf = MOS_DATA.asOfDate;
  const rows: Row[] = MOS_DATA.deadlines
    .map((d) => ({ ...d, days: daysBetween(asOf, d.due) }))
    .sort((a, b) => a.days - b.days);

  const overdue = rows.filter((r) => r.days < 0);
  const next7 = rows.filter((r) => r.days >= 0 && r.days <= 7);
  const later = rows.filter((r) => r.days > 7);
  const followups = MOS_DATA.followups;

  const Count = ({
    n,
    label,
    tone,
  }: {
    n: number;
    label: string;
    tone?: "warn";
  }) => (
    <span className="inline-flex items-center gap-1.5 rounded-card border border-glass-border bg-glass-strong px-3 py-1.5 text-sm shadow-soft backdrop-blur">
      <span
        className={cn(
          "font-semibold tabular-nums",
          tone === "warn" && n > 0
            ? "text-variance-negative"
            : "text-foreground",
        )}
      >
        {n}
      </span>
      <span className="text-muted-foreground">{label}</span>
    </span>
  );

  return (
    <div className="space-y-5">
      <section className="flex flex-wrap items-center gap-2">
        <Count n={overdue.length} label="overdue" tone="warn" />
        <Count n={next7.length} label="next 7 days" />
        <Count n={later.length} label="later" />
        <Count n={followups.length} label="waiting on someone" />
      </section>

      <DeadlineList title="Overdue" rows={overdue} tone="over" />
      <DeadlineList title="Next 7 days" rows={next7} tone="soon" />
      <DeadlineList title="Later" rows={later} tone="later" />

      {/* Waiting on someone */}
      <div className="rounded-card border border-glass-border bg-glass-strong p-5 shadow-soft backdrop-blur">
        <p className="text-sm font-semibold text-foreground">
          Waiting on someone{" "}
          <span className="text-muted-foreground">({followups.length})</span>
        </p>
        <ul className="divide-glass-border/60 mt-3 divide-y">
          {followups.map((f, i) => (
            <li
              key={i}
              className="flex items-center justify-between gap-3 py-2.5"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  {f.item}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {f.owner}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2 text-xs">
                <span className="rounded-full bg-[hsl(var(--brand-gold))]/15 px-2 py-0.5 font-medium text-[hsl(var(--gold-ink))]">
                  {f.waitingOn}
                </span>
                <span className="tabular-nums text-muted-foreground">
                  since {fmtDate(f.since)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
