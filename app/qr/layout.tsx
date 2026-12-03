import { type ReactNode } from "react";
import { redirect } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { QrContextBar } from "@/components/qr/qr-context-bar";
import { canAccessMarketingOs, canAccessQr, getCurrentUser } from "@/lib/auth-helpers";

export const dynamic = "force-dynamic";

/**
 * The QR Codes module shell — its own focused menu window (like Weekly Reports).
 * Access is gated: ADMIN always, otherwise a per-user grant (User.canManageQr).
 * When auth is disabled (no AUTH_SECRET) getCurrentUser() is a synthetic admin,
 * so the module is open in dev/preview. The public /q/<code> scan-redirect lives
 * OUTSIDE this layout and stays open to everyone.
 */
export default async function QrLayout({ children }: { children: ReactNode }) {
  const me = await getCurrentUser();
  if (!canAccessQr(me)) redirect("/dashboard");

  return (
    <AppShell
      property=""
      period=""
      userEmail={process.env.AUTH_SECRET ? (me?.email ?? null) : null}
      canQr
      canMos={!process.env.AUTH_SECRET || canAccessMarketingOs(me)}
      header={<QrContextBar />}
    >
      {children}
    </AppShell>
  );
}
