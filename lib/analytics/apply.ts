/**
 * Persist parsed arrivals into the `Arrival` fact table.
 *
 * Inserts are idempotent on (propertyCode, reservationNumber) via
 * `createMany({ skipDuplicates: true })`, so a re-scrape of the same month — or
 * an overlapping export — adds only genuinely new reservations and never
 * duplicates. (Arrivals are immutable historical facts, so insert-only is
 * correct; to apply upstream corrections, clear the affected rows and re-import.)
 * Rows are chunked to stay well under Postgres' bind-parameter limit.
 */

import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import type { ArrivalRecord } from "@/lib/analytics/types";

const CHUNK = 1000;

export interface ApplyMeta {
  source?: string;
  fileName?: string;
  /** Rows the parser saw before dedup/skip (for the audit row). */
  rowsSeen?: number;
  rowsSkipped?: number;
  uploadedBy?: string | null;
  notes?: string;
}

export interface ApplyResult {
  ok: boolean;
  /** New rows actually inserted (duplicates skipped). */
  created: number;
  /** Rows offered to the database (post-parse, post-dedup). */
  offered: number;
  /** Duplicates skipped by the unique constraint. */
  skippedDuplicates: number;
  importId: string | null;
  rangeStart: string | null;
  rangeEnd: string | null;
  message: string;
}

function* chunks<T>(arr: T[], size: number): Generator<T[]> {
  for (let i = 0; i < arr.length; i += size) yield arr.slice(i, i + size);
}

export async function applyArrivals(records: ArrivalRecord[], meta: ApplyMeta = {}): Promise<ApplyResult> {
  if (records.length === 0) {
    return { ok: false, created: 0, offered: 0, skippedDuplicates: 0, importId: null, rangeStart: null, rangeEnd: null, message: "No valid arrivals to import." };
  }

  let minT = Infinity;
  let maxT = -Infinity;
  for (const r of records) {
    const t = r.arrivalDate.getTime();
    if (t < minT) minT = t;
    if (t > maxT) maxT = t;
  }
  const rangeStart = new Date(minT);
  const rangeEnd = new Date(maxT);

  const audit = await prisma.arrivalImport.create({
    data: {
      source: meta.source ?? null,
      fileName: meta.fileName ?? null,
      rowsSeen: meta.rowsSeen ?? records.length,
      rowsImported: 0,
      rowsSkipped: meta.rowsSkipped ?? 0,
      rangeStart,
      rangeEnd,
      uploadedBy: meta.uploadedBy ?? null,
      notes: meta.notes ?? null,
    },
    select: { id: true },
  });

  let created = 0;
  for (const chunk of chunks(records, CHUNK)) {
    const res = await prisma.arrival.createMany({
      data: chunk.map((r) => ({
        propertyCode: r.propertyCode,
        reservationNumber: r.reservationNumber,
        arrivalDate: r.arrivalDate,
        departureDate: r.departureDate,
        nights: r.nights,
        physicalRooms: r.physicalRooms,
        nightlyRate: r.nightlyRate,
        guests: r.guests,
        roomCode: r.roomCode,
        roomCodeMapped: r.roomCodeMapped,
        countryCode: r.countryCode,
        countryName: r.countryName,
        agentName: r.agentName,
        channel: r.channel,
        channelDetail: r.channelDetail,
        reservationStatus: r.reservationStatus,
        bookingDate: r.bookingDate,
        leadTimeDays: r.leadTimeDays,
        sourceSheet: r.sourceSheet,
        importId: audit.id,
      })),
      skipDuplicates: true,
    });
    created += res.count;
  }

  const skippedDuplicates = records.length - created;
  await prisma.arrivalImport.update({ where: { id: audit.id }, data: { rowsImported: created } });

  await logAudit("analytics_arrivals_import", "GROUP", {
    source: meta.source ?? null,
    fileName: meta.fileName ?? null,
    created,
    offered: records.length,
    skippedDuplicates,
    rangeStart: rangeStart.toISOString().slice(0, 10),
    rangeEnd: rangeEnd.toISOString().slice(0, 10),
  }).catch(() => {});

  return {
    ok: true,
    created,
    offered: records.length,
    skippedDuplicates,
    importId: audit.id,
    rangeStart: rangeStart.toISOString().slice(0, 10),
    rangeEnd: rangeEnd.toISOString().slice(0, 10),
    message: `Imported ${created} new reservation(s)${skippedDuplicates > 0 ? `, skipped ${skippedDuplicates} already present` : ""} (${rangeStart.toISOString().slice(0, 10)} → ${rangeEnd.toISOString().slice(0, 10)}).`,
  };
}
