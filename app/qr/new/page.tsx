import Link from "next/link";
import { ArrowLeft, FileText, Image as ImageIcon, Link2 } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

const TYPES = [
  { icon: Link2, label: "URL", desc: "Point to any web link" },
  { icon: FileText, label: "PDF", desc: "Upload a PDF to host + track" },
  { icon: ImageIcon, label: "Image", desc: "Upload an image to host + track" },
];

/**
 * Phase 1 scaffold. The generator (short code, file upload, PNG/SVG download)
 * lands in Phase 2 — the foundation (data model, access control, and the public
 * /q/<code> redirect) is already in place.
 */
export default function QrNewPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <Link
        href="/qr"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back to QR codes
      </Link>

      <Card>
        <CardContent className="space-y-5 py-8">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-foreground">Create a QR code</h2>
            <p className="text-sm text-muted-foreground">
              The generator — short code, PNG/SVG download, and the dynamic redirect — arrives in
              the next phase. The foundation is already live: the data model, access control, and
              the public <span className="font-mono">/q/&lt;code&gt;</span> scan-redirect.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {TYPES.map((t) => {
              const Icon = t.icon;
              return (
                <div
                  key={t.label}
                  className="rounded-card border border-hairline bg-[var(--accent-tint)] p-4"
                >
                  <Icon className="mb-2 h-5 w-5 text-primary" aria-hidden />
                  <p className="text-sm font-semibold text-foreground">{t.label}</p>
                  <p className="text-xs text-muted-foreground">{t.desc}</p>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
