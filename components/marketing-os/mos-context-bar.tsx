"use client";

import { usePathname } from "next/navigation";

import { mosSectionTitle } from "@/lib/nav";

/** Header for the Marketing OS shell — the section title. */
export function MosContextBar() {
  const pathname = usePathname();
  return (
    <header className="glass-bar flex min-h-16 items-center justify-between gap-3 border-b border-glass-border px-4 py-3 sm:px-6">
      <div className="flex items-center gap-3">
        <h1 className="text-base font-semibold text-foreground">
          {mosSectionTitle(pathname)}
        </h1>
      </div>
      <p className="hidden text-xs text-muted-foreground sm:block">
        Marketing OS · sample data
      </p>
    </header>
  );
}
