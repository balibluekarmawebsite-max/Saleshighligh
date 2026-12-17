import { Suspense, type ReactNode } from "react";

import { AnalyticsContextBar } from "@/components/analytics/analytics-context-bar";
import { AppShell } from "@/components/layout/app-shell";
import { analyticsYearOptions } from "@/lib/analytics/data";
import { canAccessMarketingOs, canAccessQr, getCurrentUser } from "@/lib/auth-helpers";

export const dynamic = "force-dynamic";

/**
 * Marketing Analytics shell — its own focused menu window (like Marketing OS).
 * Built from the raw VHP arrival list; global property + year filters live in
 * the context bar and flow through the URL query to every page.
 */
export default async function AnalyticsLayout({ children }: { children: ReactNode }) {
  const me = await getCurrentUser();

  return (
    <AppShell
      property=""
      period=""
      userEmail={process.env.AUTH_SECRET ? (me?.email ?? null) : null}
      canMos={canAccessMarketingOs(me)}
      canQr={canAccessQr(me)}
      header={
        <Suspense fallback={<div className="glass-bar h-14 border-b border-glass-border" />}>
          <AnalyticsContextBar years={analyticsYearOptions()} />
        </Suspense>
      }
    >
      {children}
    </AppShell>
  );
}
