"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Pause, Play, Trash2 } from "lucide-react";

import { deleteQrCode, setQrActive } from "@/app/qr/actions";
import { Button } from "@/components/ui/button";

export function QrDetailActions({
  id,
  scanUrl,
  isActive,
}: {
  id: string;
  scanUrl: string;
  isActive: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(scanUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError("Couldn't copy — select and copy the link manually.");
    }
  }

  function toggle() {
    setError(null);
    start(async () => {
      const res = await setQrActive(id, !isActive);
      if (res.ok) router.refresh();
      else setError(res.message ?? "Could not update the code.");
    });
  }

  function remove() {
    if (!window.confirm("Delete this QR code? Any printed codes will stop working.")) return;
    setError(null);
    start(async () => {
      const res = await deleteQrCode(id);
      if (res.ok) router.push("/qr");
      else setError(res.message ?? "Could not delete the code.");
    });
  }

  return (
    <div className="space-y-3 border-t border-hairline pt-4">
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" className="gap-1.5" onClick={copy}>
          {copied ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4" aria-hidden />}
          {copied ? "Copied" : "Copy link"}
        </Button>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={toggle} disabled={pending}>
          {isActive ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
          {isActive ? "Pause" : "Activate"}
        </Button>
        <Button
          variant="ghost"
          size="sm"
          className="gap-1.5 text-variance-negative hover:text-variance-negative"
          onClick={remove}
          disabled={pending}
        >
          <Trash2 className="h-4 w-4" aria-hidden /> Delete
        </Button>
      </div>
      {error && <p className="text-sm text-variance-negative">{error}</p>}
    </div>
  );
}
