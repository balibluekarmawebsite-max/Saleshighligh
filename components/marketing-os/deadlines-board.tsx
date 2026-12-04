"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Circle,
  FolderKanban,
  ListChecks,
  RefreshCw,
} from "lucide-react";

import {
  buildDeadlineView,
  type DeadlineBucketKey,
  type DeadlineFilters,
  type DeadlineItem,
  type RawDeadline,
} from "@/lib/marketing-os/deadlines";
import { priorityMeta, statusMeta } from "@/lib/marketing-os/projects";
import { cn } from "@/lib/utils";
import {
  listDeadlinesAction,
  nudgeDeadlineOwnerAction,
  toggleDeadlineTaskAction,
} from "@/app/marketing-os/deadlines/actions";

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

type GroupMode = "due" | "owner" | "unit";

const PRIORITY_DOT: Record<string, string> = {
  HIGH: "bg-variance-negative",
  MEDIUM: "bg-[hsl(var(--brand-gold))]",
  LOW: "bg-muted-foreground/40",
};

function relPillClass(bucket: DeadlineBucketKey): string {
  if (bucket === "overdue")
    return "bg-variance-negative/10 text-variance-negative";
  if (bucket === "today")
    return "bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]";
  return "bg-secondary text-muted-foreground";
}

export function DeadlinesBoard({
  initial,
}: {
  initial: { raw: RawDeadline[]; today: string };
}) {
  const [raw, setRaw] = useState<RawDeadline[]>(initial.raw);
  const [today, setToday] = useState(initial.today);
  const [filters, setFilters] = useState<DeadlineFilters>({
    owner: "ALL",
    unit: "ALL",
  });
  const [group, setGroup] = useState<GroupMode>("due");
  const [busyTask, setBusyTask] = useState<string | null>(null);
  const [nudging, setNudging] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [refreshing, startRefresh] = useTransition();

  const view = useMemo(
    () => buildDeadlineView(raw, today, filters),
    [raw, today, filters],
  );

  function refresh() {
    startRefresh(async () => {
      const r = await listDeadlinesAction();
      if (r.ok && r.raw && r.today) {
        setRaw(r.raw);
        setToday(r.today);
      } else if (!r.ok) {
        setNote({ ok: false, text: r.error ?? "Could not refresh." });
      }
    });
  }

  async function toggleTask(item: DeadlineItem) {
    if (!item.taskId || busyTask) return;
    const id = item.taskId;
    setBusyTask(id);
    const prev = raw;
    // Optimistic: mark done locally so the row drops out immediately.
    setRaw((rs) => rs.map((r) => (r.taskId === id ? { ...r, done: true } : r)));
    const r = await toggleDeadlineTaskAction({ id, done: true });
    if (r.ok && r.raw && r.today) {
      setRaw(r.raw);
      setToday(r.today);
      setNote({ ok: true, text: `Completed “${item.title}”.` });
    } else {
      setRaw(prev); // revert
      setNote({ ok: false, text: r.error ?? "Could not update the task." });
    }
    setBusyTask(null);
  }

  async function nudge(projectId: string, who: string | null) {
    if (nudging) return;
    setNudging(projectId);
    const r = await nudgeDeadlineOwnerAction(projectId);
    setNote({
      ok: r.ok,
      text: r.ok
        ? `Nudge emailed${who ? ` to ${who}` : ""}.`
        : (r.message ?? "Could not send the nudge."),
    });
    setNudging(null);
  }

  const chips: { key: DeadlineBucketKey | "waiting"; n: number }[] = [
    { key: "overdue", n: view.counts.overdue },
    { key: "today", n: view.counts.today },
    { key: "week", n: view.counts.week },
    { key: "later", n: view.counts.later },
    { key: "waiting", n: view.counts.waiting },
  ];

  // Build the grouped sections for the current group mode.
  const sections: { label: string; key: string; items: DeadlineItem[] }[] =
    group === "due"
      ? view.buckets.map((b) => ({
          label: b.label,
          key: b.key,
          items: b.items,
        }))
      : groupByField(view.items, group);

  const nothing = view.counts.total === 0 && view.counts.waiting === 0;

  return (
    <div className="space-y-5">
      {/* Count chips */}
      <section className="flex flex-wrap items-center gap-2">
        {chips.map((c) => (
          <span
            key={c.key}
            className="inline-flex items-center gap-1.5 rounded-card border border-glass-border bg-glass-strong px-3 py-1.5 text-sm shadow-soft backdrop-blur"
          >
            <span
              className={cn(
                "font-semibold tabular-nums",
                (c.key === "overdue" || c.key === "waiting") && c.n > 0
                  ? "text-variance-negative"
                  : "text-foreground",
              )}
            >
              {c.n}
            </span>
            <span className="text-muted-foreground">
              {c.key === "waiting"
                ? "waiting on someone"
                : c.key === "week"
                  ? "next 7 days"
                  : c.key === "today"
                    ? "due today"
                    : c.key}
            </span>
          </span>
        ))}
        <span className="ml-auto flex items-center gap-2">
          <Link
            href="/marketing-os/projects"
            className="inline-flex items-center gap-1.5 rounded-md border border-glass-border bg-glass-strong px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-soft backdrop-blur transition-colors hover:text-foreground"
          >
            <FolderKanban className="h-3.5 w-3.5" /> Open Project Database
          </Link>
          <button
            type="button"
            onClick={refresh}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded-md border border-glass-border bg-glass-strong px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-soft backdrop-blur transition-colors hover:text-foreground disabled:opacity-60"
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", refreshing && "animate-spin")}
            />
            Refresh
          </button>
        </span>
      </section>

      {/* Filters */}
      <section className="flex flex-wrap items-center gap-2 text-sm">
        <Select
          label="Owner"
          value={filters.owner}
          onChange={(owner) => setFilters((f) => ({ ...f, owner }))}
          options={["ALL", ...view.owners]}
          allLabel="Everyone"
        />
        <Select
          label="Unit"
          value={filters.unit}
          onChange={(unit) => setFilters((f) => ({ ...f, unit }))}
          options={["ALL", ...view.units]}
          allLabel="All units"
        />
        <Select
          label="Group by"
          value={group}
          onChange={(g) => setGroup(g as GroupMode)}
          options={["due", "owner", "unit"]}
          render={(v) =>
            v === "due" ? "Due date" : v === "owner" ? "Owner" : "Unit"
          }
        />
        <span className="ml-auto text-xs text-muted-foreground">
          as of {fmtDate(today)}
        </span>
      </section>

      {note && (
        <p
          className={cn(
            "rounded-md border px-3 py-2 text-sm",
            note.ok
              ? "border-variance-positive/30 bg-variance-positive/10 text-variance-positive"
              : "border-variance-negative/30 bg-variance-negative/10 text-variance-negative",
          )}
        >
          {note.text}
        </p>
      )}

      {nothing ? (
        <div className="rounded-card border border-dashed border-glass-border bg-glass-strong p-10 text-center shadow-soft backdrop-blur">
          <CheckCircle2 className="mx-auto h-8 w-8 text-variance-positive" />
          <p className="mt-3 text-sm font-semibold text-foreground">
            Nothing due — you&apos;re all caught up
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
            Deadlines appear here automatically from projects and tasks that
            have a due date. Add due dates in the Project Database and they roll
            up into these buckets.
          </p>
        </div>
      ) : (
        <>
          {sections
            .filter((s) => s.items.length > 0)
            .map((s) => (
              <DeadlineSection
                key={s.key}
                title={s.label}
                tone={s.key === "overdue" ? "over" : "normal"}
                items={s.items}
                busyTask={busyTask}
                nudging={nudging}
                onToggle={toggleTask}
                onNudge={nudge}
              />
            ))}

          {/* Waiting on someone */}
          {view.waiting.length > 0 && (
            <div className="rounded-card border border-glass-border bg-glass-strong p-5 shadow-soft backdrop-blur">
              <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <AlertTriangle className="h-4 w-4 text-[hsl(var(--gold-ink))]" />
                Waiting on someone{" "}
                <span className="text-muted-foreground">
                  ({view.waiting.length})
                </span>
              </p>
              <ul className="divide-glass-border/60 mt-3 divide-y">
                {view.waiting.map((w) => {
                  const meta = statusMeta(w.status);
                  return (
                    <li
                      key={w.projectId}
                      className="flex items-center justify-between gap-3 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {w.projectName}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {w.owner ?? "Unassigned"}
                          {w.unit ? ` · ${w.unit}` : ""}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2 text-xs">
                        <span
                          className={cn(
                            "rounded-full px-2 py-0.5 font-medium",
                            meta.chip,
                          )}
                        >
                          {meta.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => nudge(w.projectId, w.owner)}
                          disabled={nudging === w.projectId}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground disabled:opacity-60"
                        >
                          <Bell className="h-3.5 w-3.5" />
                          {nudging === w.projectId ? "Sending…" : "Nudge"}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function groupByField(
  items: DeadlineItem[],
  field: "owner" | "unit",
): { label: string; key: string; items: DeadlineItem[] }[] {
  const map = new Map<string, DeadlineItem[]>();
  for (const it of items) {
    const label = (field === "owner" ? it.owner : it.unit) ?? "Unassigned";
    const arr = map.get(label) ?? [];
    arr.push(it);
    map.set(label, arr);
  }
  return Array.from(map.entries())
    .sort((a, b) =>
      a[0] === "Unassigned"
        ? 1
        : b[0] === "Unassigned"
          ? -1
          : a[0].localeCompare(b[0]),
    )
    .map(([label, arr]) => ({ label, key: label, items: arr }));
}

function DeadlineSection({
  title,
  tone,
  items,
  busyTask,
  nudging,
  onToggle,
  onNudge,
}: {
  title: string;
  tone: "over" | "normal";
  items: DeadlineItem[];
  busyTask: string | null;
  nudging: string | null;
  onToggle: (item: DeadlineItem) => void;
  onNudge: (projectId: string, who: string | null) => void;
}) {
  return (
    <div className="rounded-card border border-glass-border bg-glass-strong p-5 shadow-soft backdrop-blur">
      <p
        className={cn(
          "text-sm font-semibold",
          tone === "over" ? "text-variance-negative" : "text-foreground",
        )}
      >
        {title} <span className="text-muted-foreground">({items.length})</span>
      </p>
      <ul className="divide-glass-border/60 mt-3 divide-y">
        {items.map((item) => (
          <li
            key={item.key}
            className="flex items-center justify-between gap-3 py-2.5"
          >
            <div className="flex min-w-0 items-center gap-3">
              {item.kind === "task" ? (
                <button
                  type="button"
                  onClick={() => onToggle(item)}
                  disabled={busyTask === item.taskId}
                  aria-label="Mark task complete"
                  className="shrink-0 text-muted-foreground transition-colors hover:text-variance-positive disabled:opacity-50"
                >
                  {busyTask === item.taskId ? (
                    <CheckCircle2 className="h-5 w-5 animate-pulse text-variance-positive" />
                  ) : (
                    <Circle className="h-5 w-5" />
                  )}
                </button>
              ) : (
                <span
                  className="flex h-5 w-5 shrink-0 items-center justify-center text-muted-foreground"
                  title="Project deadline"
                >
                  <ListChecks className="h-4 w-4" />
                </span>
              )}
              <span
                className={cn(
                  "h-1.5 w-1.5 shrink-0 rounded-full",
                  PRIORITY_DOT[item.priority] ?? "bg-muted-foreground/40",
                )}
                title={priorityMeta(item.priority).label}
                aria-hidden
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  {item.title}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {item.projectName}
                  {item.owner ? ` · ${item.owner}` : ""}
                  {item.kind === "project" && (
                    <span className="ml-1 rounded bg-secondary px-1 py-0.5 text-[10px] font-medium uppercase tracking-wide">
                      Project
                    </span>
                  )}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2 text-xs">
              {item.bucket === "overdue" && (
                <button
                  type="button"
                  onClick={() => onNudge(item.projectId, item.owner)}
                  disabled={nudging === item.projectId}
                  aria-label="Nudge owner"
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 font-medium text-muted-foreground transition-colors hover:bg-accent/60 hover:text-foreground disabled:opacity-60"
                >
                  <Bell className="h-3.5 w-3.5" />
                </button>
              )}
              <span className="tabular-nums text-muted-foreground">
                {fmtDate(item.due)}
              </span>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 font-medium",
                  relPillClass(item.bucket),
                )}
              >
                {item.rel}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Select({
  label,
  value,
  onChange,
  options,
  allLabel = "All",
  render,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  allLabel?: string;
  render?: (v: string) => string;
}) {
  // Keep the active value selectable even if it just dropped out of the facet
  // (e.g. the last task for that owner was completed).
  const opts = options.includes(value) ? options : [value, ...options];
  return (
    <label className="inline-flex items-center gap-1.5 rounded-md border border-glass-border bg-glass-strong px-2.5 py-1.5 shadow-soft backdrop-blur">
      <span className="text-xs text-muted-foreground">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bg-transparent text-xs font-medium text-foreground outline-none"
      >
        {opts.map((o) => (
          <option key={o} value={o}>
            {o === "ALL" ? allLabel : render ? render(o) : o}
          </option>
        ))}
      </select>
    </label>
  );
}
