import {
  MOS_CONTENT_STAGES,
  MOS_DATA,
  type MosContentStage,
  type MosPlatform,
} from "@/lib/marketing-os/data";
import { cn } from "@/lib/utils";

const PLATFORM_CLASS: Record<MosPlatform, string> = {
  Instagram: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  Facebook: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  TikTok: "bg-secondary text-foreground",
  YouTube: "bg-variance-negative/10 text-variance-negative",
  Blog: "bg-brand-teal/15 text-brand-teal",
};

/** Content pipeline — a read-only Kanban board, idea → published. */
export function ContentView() {
  const items = MOS_DATA.content;
  return (
    <div className="overflow-x-auto pb-2">
      <div className="flex min-w-[900px] gap-4">
        {MOS_CONTENT_STAGES.map((stage: MosContentStage) => {
          const cards = items.filter((c) => c.stage === stage);
          return (
            <div
              key={stage}
              className="flex w-64 shrink-0 flex-col rounded-card border border-glass-border bg-glass-strong shadow-soft backdrop-blur"
            >
              <div className="flex items-center justify-between border-b border-glass-border px-3 py-2">
                <p className="text-sm font-semibold text-foreground">{stage}</p>
                <span className="rounded-full bg-secondary px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {cards.length}
                </span>
              </div>
              <div className="space-y-2 p-2">
                {cards.length === 0 ? (
                  <p className="px-1 py-4 text-center text-[11px] text-muted-foreground">
                    —
                  </p>
                ) : (
                  cards.map((c, i) => (
                    <div
                      key={i}
                      className="rounded-md border border-glass-border bg-background/50 p-2.5"
                    >
                      <p className="text-xs font-medium leading-snug text-foreground">
                        {c.title}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.5 text-[10px] font-medium",
                            PLATFORM_CLASS[c.platform],
                          )}
                        >
                          {c.platform}
                        </span>
                        <span className="truncate text-[11px] text-muted-foreground">
                          {c.unit} · {c.owner}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
