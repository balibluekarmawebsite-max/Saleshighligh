"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ChevronDown,
  FolderKanban,
  Info,
  RefreshCw,
} from "lucide-react";

import {
  buildWorkload,
  type LoadAtom,
  type MemberItem,
  type MemberLoad,
  type TeamMemberInput,
  type WorkloadTone,
} from "@/lib/marketing-os/workload";
import { cn } from "@/lib/utils";
import {
  listWorkloadAction,
  setTeamMemberAction,
} from "@/app/marketing-os/workload/actions";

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

const MAX = 120; // bar runs 0–120%; gridline marks 100%.
const PRIORITY_DOT: Record<string, string> = {
  HIGH: "bg-variance-negative",
  MEDIUM: "bg-[hsl(var(--brand-gold))]",
  LOW: "bg-muted-foreground/40",
};

function toneBar(t: WorkloadTone): string {
  return t === "over"
    ? "bg-variance-negative"
    : t === "warn"
      ? "bg-[hsl(var(--brand-gold))]"
      : "bg-brand-teal";
}
function toneText(t: WorkloadTone): string {
  return t === "over"
    ? "text-variance-negative"
    : t === "warn"
      ? "text-[hsl(var(--gold-ink))]"
      : "text-muted-foreground";
}

type SortMode = "util" | "name" | "tasks";

export function WorkloadBoard({
  initial,
}: {
  initial: { atoms: LoadAtom[]; members: TeamMemberInput[]; today: string };
}) {
  const [atoms, setAtoms] = useState<LoadAtom[]>(initial.atoms);
  const [members, setMembers] = useState<TeamMemberInput[]>(initial.members);
  const [today, setToday] = useState(initial.today);
  const [unit, setUnit] = useState("ALL");
  const [sort, setSort] = useState<SortMode>("util");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [refreshing, startRefresh] = useTransition();

  const view = useMemo(
    () => buildWorkload(atoms, members, today, { unit }),
    [atoms, members, today, unit],
  );

  const sortedMembers = useMemo(() => {
    const ms = [...view.members];
    if (sort === "name") ms.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === "tasks") ms.sort((a, b) => b.openTasks - a.openTasks);
    // "util" keeps buildWorkload's most-loaded-first order.
    return ms;
  }, [view.members, sort]);

  function refresh() {
    startRefresh(async () => {
      const r = await listWorkloadAction();
      if (r.ok && r.atoms && r.members && r.today) {
        setAtoms(r.atoms);
        setMembers(r.members);
        setToday(r.today);
      } else if (!r.ok) {
        setNote({ ok: false, text: r.error ?? "Could not refresh." });
      }
    });
  }

  function toggle(name: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  async function saveMember(input: {
    name: string;
    role: string | null;
    capacity: number;
    active: boolean;
  }) {
    setBusy(input.name);
    const r = await setTeamMemberAction(input);
    if (r.ok && r.members) {
      setMembers(r.members);
      setNote({ ok: true, text: `Saved ${input.name}.` });
    } else {
      setNote({ ok: false, text: r.error ?? "Could not save." });
    }
    setBusy(null);
  }

  const chips: { n: number | string; label: string; warn?: boolean }[] = [
    { n: view.team.people, label: "people" },
    {
      n: `${view.team.avgUtilisation}%`,
      label: "avg utilisation",
      warn: view.team.avgUtilisation > 100,
    },
    {
      n: view.team.overCapacity,
      label: "over capacity",
      warn: view.team.overCapacity > 0,
    },
    { n: view.team.openTasks, label: "open tasks" },
  ];
  if (view.unassigned.count > 0)
    chips.push({
      n: view.unassigned.count,
      label: "unassigned",
      warn: true,
    });

  return (
    <div className="space-y-5">
      {/* Summary chips */}
      <section className="flex flex-wrap items-center gap-2">
        {chips.map((c) => (
          <span
            key={c.label}
            className="inline-flex items-center gap-1.5 rounded-card border border-glass-border bg-glass-strong px-3 py-1.5 text-sm shadow-soft backdrop-blur"
          >
            <span
              className={cn(
                "font-semibold tabular-nums",
                c.warn ? "text-variance-negative" : "text-foreground",
              )}
            >
              {c.n}
            </span>
            <span className="text-muted-foreground">{c.label}</span>
          </span>
        ))}
        <span className="ml-auto flex items-center gap-2">
          <Link
            href="/marketing-os/projects"
            className="inline-flex items-center gap-1.5 rounded-md border border-glass-border bg-glass-strong px-3 py-1.5 text-xs font-medium text-muted-foreground shadow-soft backdrop-blur transition-colors hover:text-foreground"
          >
            <FolderKanban className="h-3.5 w-3.5" /> Projects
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

      {/* Controls */}
      <section className="flex flex-wrap items-center gap-2 text-sm">
        <Select
          label="Unit"
          value={unit}
          onChange={setUnit}
          options={["ALL", ...view.units]}
          allLabel="All units"
        />
        <Select
          label="Sort"
          value={sort}
          onChange={(v) => setSort(v as SortMode)}
          options={["util", "name", "tasks"]}
          render={(v) =>
            v === "util" ? "Most loaded" : v === "name" ? "Name" : "Open tasks"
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

      {/* People */}
      {sortedMembers.length === 0 ? (
        <div className="rounded-card border border-dashed border-glass-border bg-glass-strong p-10 text-center shadow-soft backdrop-blur">
          <p className="text-sm font-semibold text-foreground">
            No one assigned yet
          </p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
            Workload builds automatically from project owners and task
            assignees. Assign people to tasks in the Project Database and they
            appear here.
          </p>
        </div>
      ) : (
        <div className="rounded-card border border-glass-border bg-glass-strong p-2 shadow-soft backdrop-blur">
          <ul className="divide-glass-border/60 divide-y">
            {sortedMembers.map((m) => (
              <PersonRow
                key={m.name}
                m={m}
                open={expanded.has(m.name)}
                busy={busy === m.name}
                onToggle={() => toggle(m.name)}
                onSave={saveMember}
              />
            ))}
          </ul>
        </div>
      )}

      {/* Unassigned work */}
      {view.unassigned.count > 0 && (
        <div className="rounded-card border border-variance-negative/30 bg-variance-negative/5 p-5 shadow-soft backdrop-blur">
          <p className="flex items-center gap-2 text-sm font-semibold text-variance-negative">
            <AlertTriangle className="h-4 w-4" />
            Unassigned open tasks{" "}
            <span className="font-normal text-muted-foreground">
              ({view.unassigned.count}) — nobody is on these
            </span>
          </p>
          <ul className="mt-3 space-y-1.5">
            {view.unassigned.items.slice(0, 12).map((it, i) => (
              <li
                key={i}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <span className="min-w-0 truncate text-foreground">
                  {it.title}{" "}
                  <span className="text-xs text-muted-foreground">
                    · {it.projectName}
                  </span>
                </span>
                {it.due && (
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
                      it.overdue
                        ? "bg-variance-negative/10 text-variance-negative"
                        : "bg-secondary text-muted-foreground",
                    )}
                  >
                    {fmtDate(it.due)}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <Link
            href="/marketing-os/projects"
            className="mt-3 inline-block text-xs font-medium text-brand-teal hover:underline"
          >
            Assign owners in the Project Database →
          </Link>
        </div>
      )}

      {/* How it's calculated */}
      <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          Load is weighted open tasks — a <strong>High</strong> task is 3
          points, <strong>Medium</strong> 2, <strong>Low</strong> 1 (by the
          project&apos;s priority). Utilisation = load ÷ each person&apos;s
          capacity; the line marks 100%. Set a person&apos;s capacity and role
          by expanding their row.
        </span>
      </p>
    </div>
  );
}

function PersonRow({
  m,
  open,
  busy,
  onToggle,
  onSave,
}: {
  m: MemberLoad;
  open: boolean;
  busy: boolean;
  onToggle: () => void;
  onSave: (input: {
    name: string;
    role: string | null;
    capacity: number;
    active: boolean;
  }) => void;
}) {
  return (
    <li className="px-3 py-3.5">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center gap-3 text-left"
      >
        <ChevronDown
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-transform",
            open ? "" : "-rotate-90",
          )}
        />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-3">
            <p className="truncate text-sm font-semibold text-foreground">
              {m.name}
              {!m.active && (
                <span className="ml-2 rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium uppercase text-muted-foreground">
                  inactive
                </span>
              )}
            </p>
            <p className="shrink-0 text-xs text-muted-foreground">
              {m.projectsInvolved} projects · {m.openTasks} tasks
            </p>
          </div>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {m.role ?? "No role set"}
            {m.overdue > 0 && (
              <span className="ml-2 font-medium text-variance-negative">
                {m.overdue} overdue
              </span>
            )}
            {m.dueSoon > 0 && (
              <span className="ml-2 text-[hsl(var(--gold-ink))]">
                {m.dueSoon} due this week
              </span>
            )}
          </p>
          <div className="mt-2 flex items-center gap-3">
            <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-secondary/50">
              <div
                className={cn("h-full rounded-full", toneBar(m.tone))}
                style={{
                  width: `${(Math.min(m.utilisation, MAX) / MAX) * 100}%`,
                }}
              />
              <span
                className="absolute inset-y-0 w-px bg-foreground/30"
                style={{ left: `${(100 / MAX) * 100}%` }}
              />
            </div>
            <span
              className={cn(
                "w-12 shrink-0 text-right text-xs font-semibold tabular-nums",
                toneText(m.tone),
              )}
            >
              {m.utilisation}%
            </span>
          </div>
        </div>
      </button>

      {open && (
        <div className="ml-7 mt-3 space-y-3 border-l border-glass-border pl-4">
          <CapacityEditor m={m} busy={busy} onSave={onSave} />
          {m.items.length > 0 ? (
            <ul className="space-y-1.5">
              {m.items.map((it, i) => (
                <ItemRow key={i} it={it} />
              ))}
            </ul>
          ) : (
            <p className="text-xs text-muted-foreground">
              Nothing on their plate right now — free capacity.
            </p>
          )}
        </div>
      )}
    </li>
  );
}

function ItemRow({ it }: { it: MemberItem }) {
  const pill =
    it.days === null
      ? null
      : it.overdue
        ? "bg-variance-negative/10 text-variance-negative"
        : it.days <= 7
          ? "bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]"
          : "bg-secondary text-muted-foreground";
  return (
    <li className="flex items-center justify-between gap-3 text-sm">
      <span className="flex min-w-0 items-center gap-2">
        <span
          className={cn(
            "h-1.5 w-1.5 shrink-0 rounded-full",
            PRIORITY_DOT[it.priority] ?? "bg-muted-foreground/40",
          )}
          aria-hidden
        />
        <span className="min-w-0 truncate text-foreground">
          {it.title}
          <span className="text-xs text-muted-foreground">
            {" "}
            · {it.projectName}
          </span>
          {it.kind === "project" && (
            <span className="ml-1 rounded bg-secondary px-1 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              owns
            </span>
          )}
        </span>
      </span>
      {it.due && pill && (
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
            pill,
          )}
        >
          {fmtDate(it.due)}
        </span>
      )}
    </li>
  );
}

function CapacityEditor({
  m,
  busy,
  onSave,
}: {
  m: MemberLoad;
  busy: boolean;
  onSave: (input: {
    name: string;
    role: string | null;
    capacity: number;
    active: boolean;
  }) => void;
}) {
  const [role, setRole] = useState(m.role ?? "");
  const [capacity, setCapacity] = useState(String(m.capacity));
  const [active, setActive] = useState(m.active);

  const dirty =
    (role.trim() || null) !== (m.role ?? null) ||
    Number(capacity) !== m.capacity ||
    active !== m.active;

  return (
    <div className="flex flex-wrap items-end gap-3 rounded-md bg-secondary/30 p-3">
      <label className="flex flex-col gap-1">
        <span className="text-[11px] font-medium text-muted-foreground">
          Role
        </span>
        <input
          value={role}
          onChange={(e) => setRole(e.target.value)}
          placeholder="e.g. Social Lead"
          className="w-40 rounded-md border border-glass-border bg-background px-2 py-1 text-sm outline-none focus:border-brand-teal"
        />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-[11px] font-medium text-muted-foreground">
          Capacity (pts)
        </span>
        <input
          type="number"
          min={1}
          max={999}
          value={capacity}
          onChange={(e) => setCapacity(e.target.value)}
          className="w-24 rounded-md border border-glass-border bg-background px-2 py-1 text-sm tabular-nums outline-none focus:border-brand-teal"
        />
      </label>
      <label className="flex items-center gap-1.5 pb-1.5 text-xs text-muted-foreground">
        <input
          type="checkbox"
          checked={active}
          onChange={(e) => setActive(e.target.checked)}
          className="h-3.5 w-3.5 accent-brand-teal"
        />
        Active
      </label>
      <button
        type="button"
        disabled={!dirty || busy || !Number(capacity)}
        onClick={() =>
          onSave({
            name: m.name,
            role: role.trim() || null,
            capacity: Number(capacity),
            active,
          })
        }
        className="ml-auto rounded-md bg-brand-teal px-3 py-1.5 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
      >
        {busy ? "Saving…" : "Save"}
      </button>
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
