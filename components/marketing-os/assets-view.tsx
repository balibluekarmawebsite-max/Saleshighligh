import { MOS_DATA, type MosAssetKind } from "@/lib/marketing-os/data";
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

const KIND_CLASS: Record<MosAssetKind, string> = {
  Image: "bg-brand-teal/15 text-brand-teal",
  Video: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  PDF: "bg-variance-negative/10 text-variance-negative",
  Template: "bg-[hsl(var(--brand-gold))]/15 text-[hsl(var(--gold-ink))]",
};

/** Asset Library — shared creative catalogue by category + recent uploads. */
export function AssetsView() {
  const categories = MOS_DATA.assetCategories;
  const recent = [...MOS_DATA.assets].sort((a, b) =>
    b.added.localeCompare(a.added),
  );
  const total = categories.reduce((s, c) => s + c.count, 0);

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        <span className="font-semibold text-foreground">
          {total.toLocaleString("en-US")}
        </span>{" "}
        assets across {categories.length} categories.
      </p>

      {/* Category cards */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {categories.map((c) => (
          <div
            key={c.name}
            className="rounded-card border border-glass-border bg-glass-strong p-4 shadow-soft backdrop-blur"
          >
            <p className="text-2xl font-semibold tabular-nums text-foreground">
              {c.count.toLocaleString("en-US")}
            </p>
            <p className="mt-0.5 truncate text-sm font-medium text-foreground">
              {c.name}
            </p>
            <p className="mt-2 text-[11px] text-muted-foreground">
              {c.sizeLabel} · updated {fmtDate(c.updated)}
            </p>
          </div>
        ))}
      </section>

      {/* Recently added */}
      <div className="rounded-card border border-glass-border bg-glass-strong p-5 shadow-soft backdrop-blur">
        <p className="text-sm font-semibold text-foreground">
          Recently added{" "}
          <span className="text-muted-foreground">({recent.length})</span>
        </p>
        <ul className="divide-glass-border/60 mt-3 divide-y">
          {recent.map((a, i) => (
            <li
              key={i}
              className="flex items-center justify-between gap-3 py-2.5"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">
                  {a.name}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {a.category} · {a.unit}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2 text-xs">
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 font-medium",
                    KIND_CLASS[a.kind],
                  )}
                >
                  {a.kind}
                </span>
                <span className="tabular-nums text-muted-foreground">
                  {fmtDate(a.added)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
