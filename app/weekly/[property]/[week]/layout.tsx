import { notFound } from "next/navigation";

import { AppShell } from "@/components/layout/app-shell";
import { WeeklyContextBar } from "@/components/layout/weekly-context-bar";
import { canAccessMarketingOs, canAccessQr, getCurrentUser } from "@/lib/auth-helpers";
import { getWeeklyShellData } from "@/lib/weekly/dashboard-data";
import { isWeekId } from "@/lib/weekly/week";

export const dynamic = "force-dynamic";

export default async function WeeklyLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: { property: string; week: string };
}) {
  const shell = await getWeeklyShellData();
  const me = process.env.AUTH_SECRET ? await getCurrentUser() : null;
  const canQr = !process.env.AUTH_SECRET || canAccessQr(me);
  const canMos = !process.env.AUTH_SECRET || canAccessMarketingOs(me);
  const validProperty = shell.properties.some((p) => p.code === params.property);
  if (!validProperty || !isWeekId(params.week)) {
    notFound();
  }

  return (
    <AppShell
      property={params.property}
      period={params.week}
      userEmail={me?.email ?? null}
      canQr={canQr}
      canMos={canMos}
      header={
        <WeeklyContextBar
          properties={shell.properties}
          weeks={shell.weeksByProperty[params.property] ?? []}
          property={params.property}
          week={params.week}
        />
      }
    >
      {children}
    </AppShell>
  );
}
