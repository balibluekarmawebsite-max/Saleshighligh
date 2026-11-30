import Link from "next/link";
import { headers } from "next/headers";
import { ExternalLink, Plus, QrCode as QrIcon } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/** The shared pool of QR codes (everyone with QR access sees all of them). */
export default async function QrListPage() {
  const codes = await prisma.qrCode.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { scans: true } } },
  });

  const h = headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? "https";
  const origin = host ? `${proto}://${host}` : "";

  if (codes.length === 0) {
    return (
      <div className="mx-auto max-w-2xl">
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-16 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent text-primary">
              <QrIcon className="h-7 w-7" aria-hidden />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-semibold text-foreground">No QR codes yet</h2>
              <p className="max-w-sm text-sm text-muted-foreground">
                Create a dynamic QR that points to a link, PDF, or image — then track every
                scan (count, time, device, location) right here.
              </p>
            </div>
            <Link
              href="/qr/new"
              className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-soft transition-all duration-150 ease-out hover:-translate-y-0.5 hover:shadow-lift"
            >
              <Plus className="h-4 w-4" aria-hidden /> Create your first QR
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <Card>
      <CardContent className="p-0">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-hairline text-left text-xs uppercase tracking-wide text-muted-foreground">
                <th className="px-4 py-3 font-semibold">Title</th>
                <th className="px-4 py-3 font-semibold">Scan link</th>
                <th className="px-4 py-3 font-semibold">Type</th>
                <th className="px-4 py-3 text-right font-semibold">Scans</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody>
              {codes.map((c) => (
                <tr
                  key={c.id}
                  className="border-b border-hairline last:border-0 hover:bg-[var(--accent-tint)]"
                >
                  <td className="px-4 py-3">
                    <Link
                      href={`/qr/${c.id}`}
                      className="font-medium text-foreground hover:text-primary"
                    >
                      {c.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <a
                      href={`${origin}/q/${c.code}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline"
                    >
                      /q/{c.code}
                      <ExternalLink className="h-3 w-3" aria-hidden />
                    </a>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{c.type}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{c._count.scans}</td>
                  <td className="px-4 py-3">
                    <span
                      className={
                        c.isActive ? "text-variance-positive" : "text-muted-foreground"
                      }
                    >
                      {c.isActive ? "Active" : "Inactive"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
