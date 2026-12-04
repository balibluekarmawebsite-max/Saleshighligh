import { AdminHeader } from "@/components/layout/admin-header";
import { AppShell } from "@/components/layout/app-shell";
import {
  canAccessMarketingOs,
  canAccessQr,
  getCurrentUser,
  mosNavRestriction,
} from "@/lib/auth-helpers";
import { getShellData } from "@/lib/dashboard-data";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const shell = await getShellData();
  const me = process.env.AUTH_SECRET ? await getCurrentUser() : null;
  // Same access flags the dashboard shell computes, so the Projects switcher
  // keeps showing Marketing OS / QR Codes while you're in the Admin area.
  const canQr = !process.env.AUTH_SECRET || canAccessQr(me);
  const canMos = !process.env.AUTH_SECRET || canAccessMarketingOs(me);
  const parts = shell.defaultPath.split("/").filter(Boolean);
  const onDashboard = parts[0] === "dashboard";
  const property = onDashboard
    ? parts[1]!
    : (shell.properties[0]?.code ?? "BKDS");
  const period = onDashboard ? parts[2]! : "2026-06";

  return (
    <AppShell
      property={property}
      period={period}
      userEmail={me?.email ?? null}
      canQr={canQr}
      canMos={canMos}
      mosSections={mosNavRestriction(me)}
      header={<AdminHeader backHref={shell.defaultPath} />}
    >
      {children}
    </AppShell>
  );
}
