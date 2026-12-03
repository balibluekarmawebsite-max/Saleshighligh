import { MobileNav } from "@/components/layout/mobile-nav";
import { Sidebar } from "@/components/layout/sidebar";

/** The persistent shell: sidebar + a header slot + scrollable main content. */
export function AppShell({
  property,
  period,
  header,
  children,
  userEmail = null,
  canQr = false,
  canMos = false,
}: {
  property: string;
  period: string;
  header: React.ReactNode;
  children: React.ReactNode;
  userEmail?: string | null;
  canQr?: boolean;
  canMos?: boolean;
}) {
  return (
    <div className="flex h-screen overflow-hidden bg-transparent">
      <Sidebar property={property} period={period} userEmail={userEmail} canQr={canQr} canMos={canMos} />
      <div className="flex min-w-0 flex-1 flex-col">
        {header}
        <MobileNav property={property} period={period} />
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
