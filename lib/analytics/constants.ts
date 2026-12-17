/**
 * Static reference data for the Marketing Analytics module.
 *
 * Physical-room capacity per property and per PMS room code (supplied by the
 * business), the channel-classification rules applied to the VHP booking agent
 * string, and the lead-time (booking-window) buckets. Property TOTALS here are
 * cross-checked against `PROPERTY_BY_CODE[...].roomCount` in `@/lib/constants`
 * at module load, so the two can never silently diverge.
 */

import { PROPERTY_BY_CODE, type PropertyCode } from "@/lib/constants";

/**
 * Physical rooms per PMS room code, per property. The per-code counts sum to
 * the property's total room count (18 / 20 / 15). Codes here are the canonical
 * set; anything a workbook emits that is NOT listed is bucketed as
 * `UNMAPPED_ROOM_CODE` until the business confirms the mapping.
 */
export const ROOM_CAPACITY: Record<PropertyCode, Record<string, number>> = {
  // BKDS — Blue Karma Seminyak, 18 rooms.
  BKDS: {
    "1BSUI": 7,
    "1BDSUICO": 2,
    "1BPVL": 6,
    "2BPVL": 2,
    "2BPVLCO": 1,
  },
  // BKDU — Blue Karma Ubud, 20 rooms.
  BKDU: {
    "1BSUI": 4,
    "1BDGV": 12,
    HMVIL: 3,
    "1BPVL": 1,
  },
  // BKV — Blue Karma Village, 15 rooms. 1BDSUI covers 4 Suite Joglo + 8 One
  // Bedroom Suite (same PMS code), so 12 physical rooms.
  BKV: {
    "1BDSUI": 12,
    "2BVSD": 1,
    "1BDPVL": 1,
    DLXJOC: 1,
  },
};

/** Sentinel room code for an arrival whose PMS code isn't in ROOM_CAPACITY. */
export const UNMAPPED_ROOM_CODE = "__UNMAPPED__";

/** Known (canonical) room codes per property, derived from ROOM_CAPACITY. */
export const KNOWN_ROOM_CODES: Record<PropertyCode, Set<string>> = {
  BKDS: new Set(Object.keys(ROOM_CAPACITY.BKDS)),
  BKDU: new Set(Object.keys(ROOM_CAPACITY.BKDU)),
  BKV: new Set(Object.keys(ROOM_CAPACITY.BKV)),
};

/**
 * Legacy / unconfirmed PMS codes seen in the historical arrival exports that do
 * NOT (yet) map to a canonical capacity code. They still count toward
 * PROPERTY-level occupancy (they are real stays), but can't be attributed to a
 * room type until the business confirms the mapping. Surfaced on the Data
 * Quality page. Counts are indicative (from the sample export).
 */
export const LEGACY_ROOM_CODES: Record<PropertyCode, string[]> = {
  BKDS: ["1BRWC"],
  BKDU: ["1BRCV", "1BJGV"],
  BKV: ["DLXJO", "DLXSUI"],
};

/** Total physical rooms for a property (from the shared PROPERTIES registry). */
export function roomCountOf(code: PropertyCode): number {
  return PROPERTY_BY_CODE[code].roomCount;
}

// Load-time invariant: per-code capacity must sum to the registered room count.
for (const code of Object.keys(ROOM_CAPACITY) as PropertyCode[]) {
  const sum = Object.values(ROOM_CAPACITY[code]).reduce((a, b) => a + b, 0);
  const total = roomCountOf(code);
  if (sum !== total) {
    throw new Error(
      `ROOM_CAPACITY[${code}] sums to ${sum} but PROPERTIES roomCount is ${total}; reconcile lib/analytics/constants.ts with lib/constants.ts.`,
    );
  }
}

// ─── Channel classification ──────────────────────────────────────────────────

/** Top-level demand channel derived from the booking agent string. */
export type Channel = "OTA" | "DIRECT" | "AGENT" | "OTHER";

export const CHANNELS: Channel[] = ["OTA", "DIRECT", "AGENT", "OTHER"];

export const CHANNEL_LABEL: Record<Channel, string> = {
  OTA: "OTA",
  DIRECT: "Direct",
  AGENT: "Travel Agent",
  OTHER: "Other",
};

/**
 * Ordered classification rules, matched (first hit wins) against the normalised,
 * lower-cased agent string. `detail` is the finer label (e.g. the OTA brand);
 * when omitted the matched brand name is used as-is.
 */
export interface ChannelRule {
  test: RegExp;
  channel: Channel;
  detail?: string;
}

export const CHANNEL_RULES: ChannelRule[] = [
  // OTAs (online travel agencies).
  { test: /booking\.?com|bookingcom/, channel: "OTA", detail: "Booking.com" },
  { test: /expedia/, channel: "OTA", detail: "Expedia" },
  { test: /agoda/, channel: "OTA", detail: "Agoda" },
  { test: /airbnb/, channel: "OTA", detail: "Airbnb" },
  { test: /traveloka/, channel: "OTA", detail: "Traveloka" },
  { test: /\btiket\b|tiket\.com/, channel: "OTA", detail: "Tiket.com" },
  { test: /ctrip|trip\.?com/, channel: "OTA", detail: "Trip.com" },
  { test: /hotels?\.com/, channel: "OTA", detail: "Hotels.com" },
  { test: /hostelworld/, channel: "OTA", detail: "Hostelworld" },
  { test: /\bmg\b|hotelbeds|bedbank|webbeds/, channel: "OTA", detail: "Bedbank" },
  // Direct.
  {
    test: /walk[-\s]?in|direct|website|web\s?site|\bweb\b|online\s?form|whatsapp|\bemail\b|phone|reservation|blue\s?karma|^bk\b|house\s?use|complimentary|owner/,
    channel: "DIRECT",
    detail: "Direct",
  },
  // Travel agents / wholesalers / DMCs / corporate.
  {
    test: /travel|\bagent\b|\btour\b|\bdmc\b|wholesal|t&t|corporate|\bcorp\b|company|government|consortia/,
    channel: "AGENT",
    detail: "Travel Agent",
  },
];

// ─── Booking window (lead time) ──────────────────────────────────────────────

/** Lead-time bucket boundaries in days (upper-inclusive except the last). */
export interface LeadTimeBucket {
  key: string;
  label: string;
  /** Inclusive lower bound in days. */
  min: number;
  /** Inclusive upper bound in days, or null for the open-ended top bucket. */
  max: number | null;
}

export const LEAD_TIME_BUCKETS: LeadTimeBucket[] = [
  { key: "0-7", label: "0–7 days", min: 0, max: 7 },
  { key: "8-30", label: "8–30 days", min: 8, max: 30 },
  { key: "31-90", label: "31–90 days", min: 31, max: 90 },
  { key: "91+", label: "91+ days", min: 91, max: null },
];

export function leadTimeBucketKey(days: number): string {
  const d = Math.max(0, Math.round(days));
  for (const b of LEAD_TIME_BUCKETS) {
    if (d >= b.min && (b.max == null || d <= b.max)) return b.key;
  }
  return LEAD_TIME_BUCKETS[LEAD_TIME_BUCKETS.length - 1]!.key;
}
