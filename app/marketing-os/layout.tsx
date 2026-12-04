import { type ReactNode } from "react";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { MosContextBar } from "@/components/marketing-os/mos-context-bar";
import {
  canAccessMarketingOs,
  canAccessQr,
  getCurrentUser,
  mosNavRestriction,
} from "@/lib/auth-helpers";

export const dynamic = "force-dynamic";

/**
 * The Marketing OS module shell — its own focused menu window (like QR Codes).
 * Access is gated: ADMIN always, otherwise a per-user grant
 * (User.canAccessMarketingOs). When auth is disabled (no AUTH_SECRET)
 * getCurrentUser() is a synthetic admin, so the module is open in dev/preview.
 */
export default async function MarketingOsLayout({
  children,
}: {
  children: ReactNode;
}) {
  const me = await getCurrentUser();
  if (!canAccessMarketingOs(me)) redirect("/dashboard");

  return (
    <AppShell
      property=""
      period=""
      userEmail={process.env.AUTH_SECRET ? (me?.email ?? null) : null}
      canMos
      canQr={canAccessQr(me)}
      mosSections={mosNavRestriction(me)}
      header={<MosContextBar />}
    >
      {children}
    </AppShell>
  );
}
