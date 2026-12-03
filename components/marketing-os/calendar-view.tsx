import {
  MOS_DATA,
  type MosEvent,
  type MosEventType,
} from "@/lib/marketing-os/data";
import { cn } from "@/lib/utils";

const TYPE_CLASS: Record<MosEventType, string> = {
  Content: "bg-brand-teal/15 text-brand-teal",
  Campaign: "bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]",
  Event: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  Influencer: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  Holiday: "bg-secondary text-muted-foreground",
  Deadline: "bg-variance-negative/10 text-variance-negative",
};
const TYPES: MosEventType[] = [
  "Content",
  "Campaign",
  "Event",
  "Influencer",
  "Holiday",
  "Deadline",
];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function CalendarView() {
  const events = MOS_DATA.calendar;
  // All sample events fall in December 2026.
  const year = 2026;
  const month = 12; // 1-based
  const firstWeekday = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const todayDay = Number(MOS_DATA.asOfDate.split("-")[2]);

  const byDay = new Map<number, MosEvent[]>();
  for (const e of events) {
    const d = Number(e.date.split("-")[2]);
    const arr = byDay.get(d);
    if (arr) arr.push(e);
    else byDay.set(d, [e]);
  }

  // Leading blanks + the month's days, padded to whole weeks.
  const cells: (number | null)[] = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);
  while (cells.length % 7 !== 0) cells.push(null);

  return (
    <div className="space-y-4">
      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-muted-foreground">
        <span className="font-medium text-foreground">December 2026</span>
        {TYPES.map((t) => (
          <span key={t} className="flex items-center gap-1.5">
            <span
              className={cn(
                "inline-block h-2.5 w-2.5 rounded-sm",
                TYPE_CLASS[t],
              )}
            />
            {t}
          </span>
        ))}
      </div>

      <div className="overflow-x-auto rounded-card border border-glass-border bg-glass-strong shadow-soft backdrop-blur">
        <div className="min-w-[760px]">
          {/* Weekday header */}
          <div className="grid grid-cols-7 border-b border-glass-border">
            {WEEKDAYS.map((w) => (
              <div
                key={w}
                className="px-2 py-2 text-center text-[11px] font-medium uppercase tracking-wide text-muted-foreground"
              >
                {w}
              </div>
            ))}
          </div>
          {/* Day cells */}
          <div className="grid grid-cols-7">
            {cells.map((day, i) => {
              const evs = day ? (byDay.get(day) ?? []) : [];
              const isToday = day === todayDay;
              return (
                <div
                  key={i}
                  className={cn(
                    "border-glass-border/60 min-h-[92px] border-b border-r p-1.5 last:border-r-0",
                    day === null && "bg-background/20",
                    i % 7 === 6 && "border-r-0",
                  )}
                >
                  {day !== null && (
                    <>
                      <div
                        className={cn(
                          "mb-1 flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-medium",
                          isToday
                            ? "bg-brand-teal text-white"
                            : "text-muted-foreground",
                        )}
                      >
                        {day}
                      </div>
                      <div className="space-y-1">
                        {evs.slice(0, 3).map((e, j) => (
                          <div
                            key={j}
                            title={`${e.title}${e.unit ? ` · ${e.unit}` : ""}`}
                            className={cn(
                              "truncate rounded px-1.5 py-0.5 text-[10px] font-medium leading-tight",
                              TYPE_CLASS[e.type],
                            )}
                          >
                            {e.title}
                          </div>
                        ))}
                        {evs.length > 3 && (
                          <div className="px-1 text-[10px] text-muted-foreground">
                            +{evs.length - 3} more
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
