/**
 * Canonical in-memory shapes for the Marketing Analytics module. `ArrivalRecord`
 * is the one representation produced by the ingestor and consumed by every
 * calculation and data fetcher (the DB layer maps Prisma `Arrival` rows onto it,
 * converting Decimal → number). Keeping a single shape means the pure
 * calculation functions are unit-testable with plain objects.
 */

import type { Channel } from "@/lib/analytics/constants";
import type { PropertyCode } from "@/lib/constants";

export interface ArrivalRecord {
  propertyCode: PropertyCode;
  reservationNumber: string;
  /** Actual arrival (check-in) date, at UTC midnight. */
  arrivalDate: Date;
  departureDate: Date | null;
  /** Length of stay in nights (>= 1). */
  nights: number;
  /** Physical rooms occupied (occupancy + rooms-sold multiplier). */
  physicalRooms: number;
  /** Per-night room rate (ADR) in IDR. */
  nightlyRate: number;
  guests: number | null;
  /** Normalised PMS room code (upper-cased, whitespace-stripped). */
  roomCode: string;
  /** True when roomCode is a known capacity code for the property. */
  roomCodeMapped: boolean;
  countryCode: string | null;
  countryName: string;
  agentName: string | null;
  channel: Channel;
  channelDetail: string | null;
  reservationStatus: string | null;
  bookingDate: Date | null;
  leadTimeDays: number | null;
  sourceSheet: string | null;
}

/** A row that the ingestor could not turn into an ArrivalRecord. */
export interface IngestIssue {
  sheet: string;
  row: number;
  reason: string;
}

/** Result of parsing one arrival workbook (or scraper payload). */
export interface IngestResult {
  records: ArrivalRecord[];
  /** Rows seen across all parsed sheets (excludes header rows). */
  rowsSeen: number;
  /** Rows dropped before dedup (missing required fields, unparseable dates). */
  skipped: number;
  /** Duplicate (propertyCode + reservationNumber) collisions removed. */
  duplicates: number;
  /** Per-sheet parse summary. */
  sheets: IngestSheetSummary[];
  issues: IngestIssue[];
}

export interface IngestSheetSummary {
  sheet: string;
  propertyCode: PropertyCode | null;
  year: number | null;
  month: number | null;
  rows: number;
  kept: number;
  skipped: number;
}
