import {
  MOS_DATA,
  type MosPriority,
  type MosStatus,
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
function fmtDue(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${d} ${MON[Number(m) - 1] ?? m}`;
}

const STATUS_CLASS: Record<MosStatus, string> = {
  "On track": "bg-variance-positive/10 text-variance-positive",
  "At risk": "bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]",
  Blocked: "bg-variance-negative/10 text-variance-negative",
  Done: "bg-secondary text-muted-foreground",
};

const PRIORITY_CLASS: Record<MosPriority, string> = {
  High: "bg-variance-negative/10 text-variance-negative",
  Medium: "bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]",
  Low: "bg-secondary text-muted-foreground",
};

const STATUS_ORDER: MosStatus[] = ["On track", "At risk", "Blocked", "Done"];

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

export function ProjectsView() {
  const projects = MOS_DATA.projects;
  const now = new Date(MOS_DATA.asOfDate);
  const counts = STATUS_ORDER.map((s) => ({
    status: s,
    n: projects.filter((p) => p.status === s).length,
  }));

  return (
    <div className="space-y-5">
      {/* Summary chips by status */}
      <section className="flex flex-wrap items-center gap-2">
        <span className="rounded-card border border-glass-border bg-glass-strong px-3 py-1.5 text-sm shadow-soft backdrop-blur">
          <span className="font-semibold text-foreground">
            {projects.length}
          </span>{" "}
          <span className="text-muted-foreground">projects</span>
        </span>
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

      {/* Pipeline table */}
      <div className="overflow-x-auto rounded-card border border-glass-border bg-glass-strong shadow-soft backdrop-blur">
        <table className="w-full min-w-[820px] text-sm">
          <thead>
            <tr className="border-b border-glass-border text-left text-xs font-medium text-muted-foreground">
              <th className="px-4 py-2.5">Project</th>
              <th className="px-3 py-2.5">Unit</th>
              <th className="px-3 py-2.5">Owner</th>
              <th className="px-3 py-2.5">Priority</th>
              <th className="px-3 py-2.5">Stage</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="w-40 px-3 py-2.5">Progress</th>
              <th className="px-3 py-2.5">Due</th>
            </tr>
          </thead>
          <tbody>
            {projects.map((p) => {
              const overdue = p.status !== "Done" && new Date(p.due) < now;
              return (
                <tr
                  key={p.name}
                  className="border-glass-border/60 border-b last:border-0"
                >
                  <td className="px-4 py-2.5 font-medium text-foreground">
                    {p.name}
                  </td>
                  <td className="px-3 py-2.5 text-muted-foreground">
                    {p.unit}
                  </td>
                  <td className="px-3 py-2.5 text-muted-foreground">
                    {p.owner}
                  </td>
                  <td className="px-3 py-2.5">
                    <Chip
                      label={p.priority}
                      className={PRIORITY_CLASS[p.priority]}
                    />
                  </td>
                  <td className="px-3 py-2.5 text-muted-foreground">
                    {p.stage}
                  </td>
                  <td className="px-3 py-2.5">
                    <Chip label={p.status} className={STATUS_CLASS[p.status]} />
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary/50">
                        <div
                          className={cn(
                            "h-full rounded-full",
                            p.status === "Blocked"
                              ? "bg-variance-negative"
                              : "bg-brand-teal",
                          )}
                          style={{ width: `${p.progress}%` }}
                        />
                      </div>
                      <span className="w-8 text-right text-xs tabular-nums text-muted-foreground">
                        {p.progress}%
                      </span>
                    </div>
                  </td>
                  <td
                    className={cn(
                      "whitespace-nowrap px-3 py-2.5 tabular-nums",
                      overdue
                        ? "font-medium text-variance-negative"
                        : "text-muted-foreground",
                    )}
                  >
                    {fmtDue(p.due)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
