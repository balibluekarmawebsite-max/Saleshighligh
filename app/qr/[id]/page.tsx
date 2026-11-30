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

import { QrDeviceDonut, QrScansOverTime } from "@/components/qr/qr-analytics";
import { QrDetailActions } from "@/components/qr/qr-detail-actions";
import { Card, CardContent } from "@/components/ui/card";
import { flagEmoji } from "@/lib/geo";
import { getQrAnalytics } from "@/lib/qr/analytics";
import { prisma } from "@/lib/prisma";
import { qrPngDataUrl } from "@/lib/qr/image";
import { publicOrigin } from "@/lib/qr/url";
import { cn } from "@/lib/utils";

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
  const analytics = await getQrAnalytics(qr.id);
  const TypeIcon = TYPE_ICON[qr.type];
  const target = qr.type === "URL" ? qr.targetUrl : qr.fileUrl;
  const maxCountry = analytics.countries[0]?.count ?? 1;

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

      {/* ── Scan analytics ──────────────────────────────────────────── */}
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-foreground">Scan analytics</h2>
          {analytics.total > 0 && (
            <a
              href={`/qr/${qr.id}/export`}
              className="inline-flex items-center gap-1.5 rounded-full border border-glass-border bg-glass-strong px-3 py-1.5 text-sm font-medium text-foreground backdrop-blur transition-all duration-150 ease-out hover:-translate-y-0.5 hover:shadow-lift"
            >
              <Download className="h-4 w-4" aria-hidden /> Download CSV
            </a>
          )}
        </div>

        {analytics.total === 0 ? (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              No scans yet — share this code and scans will show up here (count, time, device,
              country) within seconds.
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Kpi label="Total scans" value={analytics.total} />
              <Kpi label="Real scans" value={analytics.real} accent />
              <Kpi label="Last 7 days" value={analytics.last7} />
              <Kpi label="Bots filtered" value={analytics.bots} muted />
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardContent className="space-y-2 py-4">
                  <p className="text-sm font-medium text-foreground">
                    Scans over time{" "}
                    <span className="text-xs font-normal text-muted-foreground">(last 30 days)</span>
                  </p>
                  <QrScansOverTime data={analytics.series} />
                </CardContent>
              </Card>
              <Card>
                <CardContent className="space-y-3 py-4">
                  <p className="text-sm font-medium text-foreground">Devices</p>
                  {analytics.devices.length ? (
                    <QrDeviceDonut data={analytics.devices} />
                  ) : (
                    <Empty>No device data yet.</Empty>
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <Card>
                <CardContent className="space-y-3 py-4">
                  <p className="text-sm font-medium text-foreground">Top countries</p>
                  {analytics.countries.length ? (
                    <ul className="space-y-2">
                      {analytics.countries.map((c) => (
                        <li key={c.code} className="flex items-center gap-3 text-sm">
                          <span className="w-6 text-base leading-none">{flagEmoji(c.code)}</span>
                          <span className="w-7 font-mono text-xs text-muted-foreground">{c.code}</span>
                          <span className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--accent-tint)]">
                            <span
                              className="block h-full rounded-full bg-brand-teal"
                              style={{ width: `${Math.max(4, (c.count / maxCountry) * 100)}%` }}
                            />
                          </span>
                          <span className="w-8 text-right tabular-nums text-muted-foreground">
                            {c.count}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <Empty>No country data yet.</Empty>
                  )}
                </CardContent>
              </Card>
              <Card>
                <CardContent className="space-y-3 py-4">
                  <p className="text-sm font-medium text-foreground">Top referrers</p>
                  {analytics.referrers.length ? (
                    <ul className="space-y-2 text-sm">
                      {analytics.referrers.map((r) => (
                        <li key={r.host} className="flex items-center gap-2">
                          <span className="truncate text-foreground">{r.host}</span>
                          <span className="ml-auto tabular-nums text-muted-foreground">{r.count}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <Empty>No referrers yet (scans opened directly).</Empty>
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="grid gap-4 md:grid-cols-[240px_1fr]">
              {/* Date-by-date records */}
              <Card>
                <CardContent className="space-y-3 py-4">
                  <p className="text-sm font-medium text-foreground">Daily records</p>
                  <div className="max-h-80 overflow-y-auto">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 bg-[var(--glass-strong)] backdrop-blur">
                        <tr className="border-b border-hairline text-left text-xs uppercase tracking-wide text-muted-foreground">
                          <th className="px-2 py-2 font-semibold">Date</th>
                          <th className="px-2 py-2 text-right font-semibold">Scans</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analytics.byDay.map((d) => (
                          <tr key={d.date} className="border-b border-hairline last:border-0">
                            <td className="px-2 py-1.5 tabular-nums text-foreground">{d.date}</td>
                            <td className="px-2 py-1.5 text-right tabular-nums text-muted-foreground">
                              {d.count}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>

              {/* Detailed scan log */}
              <Card>
                <CardContent className="space-y-3 py-4">
                  <p className="text-sm font-medium text-foreground">
                    Scan log{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      (latest {analytics.recent.length})
                    </span>
                  </p>
                  <div className="max-h-80 overflow-auto">
                    <table className="w-full text-sm">
                      <thead className="sticky top-0 bg-[var(--glass-strong)] backdrop-blur">
                        <tr className="border-b border-hairline text-left text-xs uppercase tracking-wide text-muted-foreground">
                          <th className="px-3 py-2 font-semibold">When (UTC)</th>
                          <th className="px-3 py-2 font-semibold">Device</th>
                          <th className="px-3 py-2 font-semibold">Browser</th>
                          <th className="px-3 py-2 font-semibold">OS</th>
                          <th className="px-3 py-2 font-semibold">Country</th>
                          <th className="px-3 py-2 font-semibold">From</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analytics.recent.map((s, i) => (
                          <tr
                            key={`${s.scannedAt.toISOString()}-${i}`}
                            className="border-b border-hairline last:border-0"
                          >
                            <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">
                              {s.scannedAt.toISOString().slice(0, 16).replace("T", " ")}
                              {s.isBot && (
                                <span className="ml-1.5 rounded bg-muted px-1 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                                  bot
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2 capitalize">{s.deviceType ?? "—"}</td>
                            <td className="px-3 py-2 text-muted-foreground">{s.browser ?? "—"}</td>
                            <td className="px-3 py-2 text-muted-foreground">{s.os ?? "—"}</td>
                            <td className="whitespace-nowrap px-3 py-2">
                              {s.country ? `${flagEmoji(s.country)} ${s.country}` : "—"}
                            </td>
                            <td className="px-3 py-2 text-muted-foreground">{s.referrer ?? "direct"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Kpi({
  label,
  value,
  accent,
  muted,
}: {
  label: string;
  value: number;
  accent?: boolean;
  muted?: boolean;
}) {
  return (
    <div className="glass-panel px-4 py-3">
      <p
        className={cn(
          "text-2xl font-semibold tabular-nums",
          accent ? "text-primary" : muted ? "text-muted-foreground" : "text-foreground",
        )}
      >
        {value.toLocaleString("en-US")}
      </p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{children}</p>;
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
