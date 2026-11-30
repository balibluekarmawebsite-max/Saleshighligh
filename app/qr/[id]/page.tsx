import { type ReactNode } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
} from "lucide-react";

import { QrDetailActions } from "@/components/qr/qr-detail-actions";
import { Card, CardContent } from "@/components/ui/card";
import { prisma } from "@/lib/prisma";
import { qrPngDataUrl } from "@/lib/qr/image";
import { publicOrigin } from "@/lib/qr/url";

export const dynamic = "force-dynamic";

const TYPE_ICON = { URL: Link2, PDF: FileText, IMAGE: ImageIcon } as const;

export default async function QrDetailPage({ params }: { params: { id: string } }) {
  const qr = await prisma.qrCode.findUnique({
    where: { id: params.id },
    include: {
      _count: { select: { scans: true } },
      createdBy: { select: { name: true, email: true } },
    },
  });
  if (!qr) notFound();

  const origin = publicOrigin(headers());
  const scanUrl = `${origin}/q/${qr.code}`;
  const png = await qrPngDataUrl(scanUrl);
  const TypeIcon = TYPE_ICON[qr.type];
  const target = qr.type === "URL" ? qr.targetUrl : qr.fileUrl;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Link
        href="/qr"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back to QR codes
      </Link>

      <div className="grid gap-4 md:grid-cols-[320px_1fr]">
        <Card>
          <CardContent className="flex flex-col items-center gap-4 py-6">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={png}
              alt={`QR code for ${qr.title}`}
              className="h-56 w-56 rounded-card bg-white p-2 shadow-soft"
            />
            <div className="flex gap-2">
              <a
                href={`/qr/${qr.id}/qr?format=png`}
                className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground shadow-soft transition-all duration-150 ease-out hover:-translate-y-0.5 hover:shadow-lift"
              >
                <Download className="h-4 w-4" aria-hidden /> PNG
              </a>
              <a
                href={`/qr/${qr.id}/qr?format=svg`}
                className="inline-flex items-center gap-1.5 rounded-full border border-glass-border bg-glass-strong px-3 py-1.5 text-sm font-semibold text-foreground backdrop-blur transition-all duration-150 ease-out hover:-translate-y-0.5 hover:shadow-lift"
              >
                <Download className="h-4 w-4" aria-hidden /> SVG
              </a>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="space-y-5 py-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h1 className="text-xl font-semibold text-foreground">{qr.title}</h1>
                <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted-foreground">
                  <TypeIcon className="h-4 w-4" aria-hidden /> {qr.type}
                  <span aria-hidden>·</span>
                  <span className={qr.isActive ? "text-variance-positive" : "text-muted-foreground"}>
                    {qr.isActive ? "Active" : "Paused"}
                  </span>
                </p>
              </div>
              <div className="rounded-card bg-[var(--accent-tint)] px-4 py-2 text-center">
                <p className="text-2xl font-semibold tabular-nums text-foreground">{qr._count.scans}</p>
                <p className="text-[11px] uppercase tracking-wide text-muted-foreground">scans</p>
              </div>
            </div>

            <div className="space-y-3 text-sm">
              <Row label="Scan link">
                <a
                  href={scanUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 break-all font-mono text-xs text-primary hover:underline"
                >
                  {scanUrl}
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
                </a>
              </Row>
              <Row label="Target">
                {target ? (
                  <a
                    href={target}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 break-all text-primary hover:underline"
                  >
                    {qr.type === "URL" ? target : (qr.fileName ?? "file")}
                    <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
                  </a>
                ) : (
                  <span className="text-muted-foreground">—</span>
                )}
              </Row>
              <Row label="Created">
                <span className="text-muted-foreground">
                  {qr.createdBy?.name ?? qr.createdBy?.email ?? "—"}
                </span>
              </Row>
            </div>

            <QrDetailActions id={qr.id} scanUrl={scanUrl} isActive={qr.isActive} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[88px_1fr] items-baseline gap-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
