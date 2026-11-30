import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { QrCreateForm } from "@/components/qr/qr-create-form";
import { Card, CardContent } from "@/components/ui/card";

export const dynamic = "force-dynamic";

export default function QrNewPage() {
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <Link
        href="/qr"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back to QR codes
      </Link>

      <Card>
        <CardContent className="py-7">
          <h2 className="mb-5 text-lg font-semibold text-foreground">Create a QR code</h2>
          <QrCreateForm />
        </CardContent>
      </Card>
    </div>
  );
}
