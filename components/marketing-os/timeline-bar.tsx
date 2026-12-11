"use client";

import {
  timelineStateLabel,
  type TimelineSummary,
} from "@/lib/marketing-os/timelines";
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
function fmtShort(ymd: string | null): string {
  if (!ymd) return "—";
  const [, m, d] = ymd.split("-");
  return `${Number(d)} ${MON[Number(m) - 1] ?? m}`;
}

const DOT: Record<string, string> = {
  done: "bg-green-500",
  overdue: "bg-orange-500",
  pending: "bg-yellow-400",
};

/**
 * A project's timeline as a segmented progress bar: one block per phase, ticked
 * phases green, overdue ones orange, the rest yellow. With `showLabels`, the
 * phases (name + deadline) are listed beneath, so the blocks carry their detail.
 */
export function TimelineBar({
  summary,
  showLabels = true,
}: {
  summary: TimelineSummary;
  showLabels?: boolean;
}) {
  if (summary.total === 0) return null;
  return (
    <div className="space-y-2">
      <div
        className="flex items-stretch gap-1"
        role="img"
        aria-label={`Timeline: ${summary.doneCount} of ${summary.total} phases done${
          summary.overdueCount > 0 ? `, ${summary.overdueCount} overdue` : ""
        }`}
      >
        {summary.segments.map((s) => (
          <div
            key={s.id}
            title={`${s.index}. ${s.title} · ${fmtShort(s.due)} · ${timelineStateLabel(
              s.state,
            )}`}
            className={cn("h-2.5 flex-1 rounded-sm transition-colors", s.color)}
          />
        ))}
      </div>
      {showLabels && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1">
          {summary.segments.map((s) => (
            <li
              key={s.id}
              className="inline-flex items-center gap-1.5 text-[11px]"
            >
              <span
                className={cn("h-2 w-2 shrink-0 rounded-full", DOT[s.state])}
                aria-hidden
              />
              <span
                className={cn(
                  "font-medium",
                  s.state === "done"
                    ? "text-muted-foreground line-through"
                    : "text-foreground",
                )}
              >
                {s.title}
              </span>
              {s.due && (
                <span
                  className={cn(
                    "tabular-nums",
                    s.state === "overdue"
                      ? "font-medium text-variance-negative"
                      : "text-muted-foreground",
                  )}
                >
                  {fmtShort(s.due)}
                </span>
              )}
              {s.assignees.length > 0 && (
                <span className="text-muted-foreground/70">
                  · {s.assignees.join(", ")}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
