"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Images, Trash2 } from "lucide-react";

import {
  addPromotionImage,
  deletePromotionImage,
  updatePromotionCaption,
} from "@/app/dashboard/[property]/[period]/plans/promo-actions";
import type { PromoImageRow } from "@/lib/dashboard-data";
import { cn } from "@/lib/utils";

type Msg = { ok: boolean; text: string } | null;

/** One stored image: thumbnail + editable caption + delete (editors). */
function ImageItem({ img, canEdit }: { img: PromoImageRow; canEdit: boolean }) {
  const router = useRouter();
  const [caption, setCaption] = useState(img.caption ?? "");
  const [busy, start] = useTransition();

  function saveCaption() {
    if (caption.trim() === (img.caption ?? "").trim()) return;
    start(async () => {
      await updatePromotionCaption({ id: img.id, caption });
      router.refresh();
    });
  }
  function remove() {
    if (!confirm("Remove this image?")) return;
    start(async () => {
      await deletePromotionImage(img.id);
      router.refresh();
    });
  }

  return (
    <div className="overflow-hidden rounded-md border border-border bg-card">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={img.imageUrl}
        alt={img.caption ?? "Promotion"}
        className="max-h-48 w-full bg-secondary/20 object-contain"
      />
      <div className="space-y-1 p-2">
        {canEdit ? (
          <div className="flex items-center gap-1">
            <input
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              onBlur={saveCaption}
              placeholder="Caption…"
              disabled={busy}
              className="min-w-0 flex-1 rounded border border-border bg-card px-1.5 py-1 text-xs text-foreground placeholder:text-muted-foreground focus:border-brand-teal focus:outline-none"
            />
            <button
              type="button"
              onClick={remove}
              disabled={busy}
              title="Remove"
              className="shrink-0 rounded p-1 text-variance-negative hover:bg-variance-negative/10 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : (
          img.caption && (
            <p className="text-xs text-muted-foreground">{img.caption}</p>
          )
        )}
      </div>
    </div>
  );
}

/** The add-image control for a unit. Supports adding SEVERAL offers at once
 *  (select multiple files) and appends to whatever the unit already has. */
function AddControl({
  property,
  period,
  unit,
  hasItems,
  noun = "offer",
}: {
  property: string;
  period: string;
  unit: string;
  hasItems: boolean;
  noun?: string;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [caption, setCaption] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  const [busy, start] = useTransition();

  function add() {
    const files = Array.from(fileRef.current?.files ?? []);
    if (files.length === 0) {
      setMsg({ ok: false, text: "Choose an image first." });
      return;
    }
    setMsg(null);
    start(async () => {
      let added = 0;
      let firstError: string | null = null;
      // Each image is its own upload (keeps every file under the request limit).
      // A typed caption applies only when adding a single image; for a batch,
      // leave captions blank and let each be edited on its thumbnail afterwards.
      for (const f of files) {
        const fd = new FormData();
        fd.set("property", property);
        fd.set("period", period);
        fd.set("unit", unit);
        fd.set("caption", files.length === 1 ? caption : "");
        fd.set("file", f);
        const r = await addPromotionImage(fd);
        if (r.ok) added += 1;
        else if (!firstError) firstError = r.message ?? "Could not add.";
      }
      if (added > 0) {
        setCaption("");
        if (fileRef.current) fileRef.current.value = "";
        setMsg(
          firstError
            ? { ok: false, text: `Added ${added} — but: ${firstError}` }
            : null,
        );
        router.refresh();
      } else {
        setMsg({ ok: false, text: firstError ?? "Could not add." });
      }
    });
  }

  return (
    <div className="space-y-1.5 rounded-md border border-dashed border-border p-2">
      <input
        ref={fileRef}
        type="file"
        multiple
        accept="image/png,image/jpeg,image/webp"
        className="block w-full text-[11px] text-muted-foreground file:mr-2 file:rounded file:border-0 file:bg-brand-teal/10 file:px-2 file:py-1 file:text-[11px] file:text-brand-teal"
      />
      <input
        value={caption}
        onChange={(e) => setCaption(e.target.value)}
        placeholder="Caption (optional — one image)"
        className="w-full rounded border border-border bg-card px-1.5 py-1 text-xs text-foreground placeholder:text-muted-foreground focus:border-brand-teal focus:outline-none"
      />
      <button
        type="button"
        onClick={add}
        disabled={busy}
        className="inline-flex items-center gap-1 rounded-md border border-brand-teal px-2 py-1 text-xs font-medium text-brand-teal hover:bg-brand-teal/10 disabled:opacity-50"
      >
        <ImagePlus className="h-3.5 w-3.5" />{" "}
        {busy ? "Uploading…" : hasItems ? "Add another image" : "Add image"}
      </button>
      <p className="text-[10px] text-muted-foreground">
        Tip: select several files to add multiple {noun}s at once.
      </p>
      {msg && (
        <p
          className={cn(
            "text-[11px]",
            msg.ok ? "text-variance-positive" : "text-variance-negative",
          )}
        >
          {msg.text}
        </p>
      )}
    </div>
  );
}

/** One unit's image gallery. Used for promo units (Rooms / restaurant / spa /
 *  Wellness) and, with a different noun/empty text, the Publication parts. */
export function UnitGallery({
  property,
  period,
  unit,
  label,
  items,
  canEdit,
  noun = "offer",
  emptyText = "No promo images",
}: {
  property: string;
  period: string;
  unit: string;
  label: string;
  items: PromoImageRow[];
  canEdit: boolean;
  /** Singular noun for the count + add tip ("offer", "image", …). */
  noun?: string;
  emptyText?: string;
}) {
  return (
    <div className="space-y-3 rounded-lg border border-border p-4">
      <p className="text-sm font-semibold text-foreground">
        {label}
        {items.length > 0 && (
          <span className="ml-1.5 text-xs font-normal text-muted-foreground">
            ({items.length} {noun}
            {items.length === 1 ? "" : "s"})
          </span>
        )}
      </p>
      {items.length > 0 ? (
        <div className="space-y-2">
          {items.map((img) => (
            <ImageItem key={img.id} img={img} canEdit={canEdit} />
          ))}
        </div>
      ) : (
        <div className="flex aspect-[4/3] items-center justify-center rounded-md border border-dashed border-border bg-secondary/40">
          <span className="flex flex-col items-center gap-1 text-xs text-muted-foreground">
            <Images className="h-5 w-5" aria-hidden />
            {emptyText}
          </span>
        </div>
      )}
      {canEdit && (
        <AddControl
          property={property}
          period={period}
          unit={unit}
          hasItems={items.length > 0}
          noun={noun}
        />
      )}
    </div>
  );
}

/** Ongoing-promotion image galleries, one per unit. */
export function PromoGalleries({
  property,
  period,
  units,
  images,
  canEdit,
}: {
  property: string;
  period: string;
  units: { key: string; label: string }[];
  images: Record<string, PromoImageRow[]>;
  canEdit: boolean;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {units.map((u) => (
        <UnitGallery
          key={u.key}
          property={property}
          period={period}
          unit={u.key}
          label={u.label}
          items={images[u.key] ?? []}
          canEdit={canEdit}
        />
      ))}
    </div>
  );
}
