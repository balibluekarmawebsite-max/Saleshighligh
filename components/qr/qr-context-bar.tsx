"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Plus } from "lucide-react";

import { qrSectionTitle } from "@/lib/nav";

/** Top bar for the QR Codes area: section title + a "Create QR" shortcut. */
export function QrContextBar() {
  const pathname = usePathname();
  const title = qrSectionTitle(pathname);
  const onCreate = pathname === "/qr/new";

  return (
    <header className="glass-bar flex min-h-16 items-center justify-between gap-3 border-b border-glass-border px-4 py-3 sm:px-6">
      <h1 className="text-base font-semibold text-foreground">{title}</h1>
      {!onCreate && (
        <Link
          href="/qr/new"
          className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground shadow-soft transition-all duration-150 ease-out hover:-translate-y-0.5 hover:shadow-lift"
        >
          <Plus className="h-4 w-4" aria-hidden /> Create QR
        </Link>
      )}
    </header>
  );
}
