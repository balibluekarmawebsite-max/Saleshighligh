"use client";

import { type FormEvent, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, Image as ImageIcon, Link2, Loader2 } from "lucide-react";

import { createQrCode } from "@/app/qr/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type QType = "URL" | "PDF" | "IMAGE";

const TABS: { key: QType; label: string; icon: typeof Link2 }[] = [
  { key: "URL", label: "URL", icon: Link2 },
  { key: "PDF", label: "PDF", icon: FileText },
  { key: "IMAGE", label: "Image", icon: ImageIcon },
];

const ACCEPT: Record<QType, string> = {
  URL: "",
  PDF: "application/pdf",
  IMAGE: "image/png,image/jpeg,image/webp",
};

const MAX_FILE_BYTES = 8 * 1024 * 1024; // keep in sync with createQrCode's server cap

export function QrCreateForm() {
  const router = useRouter();
  const [type, setType] = useState<QType>("URL");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    // Client-side guards — the server re-validates, but these give instant
    // feedback and stop an over-limit upload before it hits the body limit.
    if (!title.trim()) return setError("A title is required.");
    if (type === "URL") {
      if (!url.trim()) return setError("Enter a destination URL.");
    } else {
      if (!file) return setError("Choose a file to upload.");
      if (file.size > MAX_FILE_BYTES) return setError("File is too large (max 8 MB).");
    }

    const fd = new FormData();
    fd.set("type", type);
    fd.set("title", title);
    if (type === "URL") fd.set("targetUrl", url);
    else if (file) fd.set("file", file);

    start(async () => {
      try {
        const res = await createQrCode(fd);
        if (res.ok && res.id) router.push(`/qr/${res.id}`);
        else setError(res.message ?? "Could not create the QR code.");
      } catch {
        // A transport-level failure (e.g. body-size limit) rejects the action.
        setError("Upload failed — try a smaller file (max 8 MB).");
      }
    });
  }

  const inputClass =
    "w-full rounded-md border border-glass-border bg-glass-strong px-3 py-2 text-sm text-foreground backdrop-blur placeholder:text-muted-foreground";

  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="seg w-full sm:w-fit">
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = t.key === type;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setType(t.key);
                setFile(null);
                setError(null);
              }}
              aria-current={active ? "page" : undefined}
              className={cn(
                "seg-item flex flex-1 items-center justify-center gap-1.5 px-3 py-1.5 text-sm sm:flex-none",
                active && "seg-item-active",
              )}
            >
              <Icon className="h-4 w-4" aria-hidden /> {t.label}
            </button>
          );
        })}
      </div>

      <label className="block space-y-1.5">
        <span className="text-sm font-medium text-foreground">Title</span>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Seminyak dinner menu"
          className={inputClass}
        />
      </label>

      {type === "URL" ? (
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-foreground">Destination URL</span>
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="example.com/menu"
            inputMode="url"
            className={inputClass}
          />
        </label>
      ) : (
        <label className="block space-y-1.5">
          <span className="text-sm font-medium text-foreground">
            {type === "PDF" ? "PDF file" : "Image file"}
          </span>
          <input
            type="file"
            accept={ACCEPT[type]}
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className={cn(
              inputClass,
              "file:mr-3 file:rounded-md file:border-0 file:bg-accent file:px-3 file:py-1 file:text-sm file:font-medium file:text-accent-foreground",
            )}
          />
          <span className="text-xs text-muted-foreground">
            {type === "PDF" ? "PDF up to 8 MB." : "PNG, JPG or WebP up to 8 MB."}
          </span>
        </label>
      )}

      {error && <p className="text-sm text-variance-negative">{error}</p>}

      <Button type="submit" disabled={pending} className="gap-1.5">
        {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        {pending ? "Creating…" : "Create QR code"}
      </Button>
    </form>
  );
}
