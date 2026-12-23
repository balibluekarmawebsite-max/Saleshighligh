import { describe, it, expect } from "vitest";

import {
  allocatedRoomNights,
  arrivalsInRange,
  bookingWindow,
  channelMix,
  dataQuality,
  lengthOfStay,
  monthRange,
  nationalityMix,
  performance,
  precedingRange,
  rangeDays,
  roomNightsByWeekday,
  shiftRangeByYears,
  yearRange,
} from "./calculations";
import type { ArrivalRecord } from "./types";

type RecInput = { arrivalDate: string; nights: number } & Partial<Omit<ArrivalRecord, "arrivalDate">>;

function rec(p: RecInput): ArrivalRecord {
  const { arrivalDate, ...rest } = p;
  return {
    propertyCode: "BKDS",
    reservationNumber: `r${arrivalDate}-${p.nights}-${Math.round(p.nightlyRate ?? 0)}`,
    arrivalDate: new Date(`${arrivalDate}T00:00:00.000Z`),
    departureDate: null,
    physicalRooms: 1,
    nightlyRate: 2_000_000,
    guests: 2,
    roomCode: "1BPVL",
    roomCodeMapped: true,
    countryCode: "AU",
    countryName: "Australia",
    agentName: "Booking.com",
    channel: "OTA",
    channelDetail: "Booking.com",
    reservationStatus: "Departed",
    bookingDate: null,
    leadTimeDays: null,
    sourceSheet: "test",
    ...rest,
  };
}

describe("range helpers", () => {
  it("counts days correctly", () => {
    expect(rangeDays(monthRange(2024, 1))).toBe(31);
    expect(rangeDays(monthRange(2024, 2))).toBe(29); // leap
    expect(rangeDays(yearRange(2024))).toBe(366);
    expect(rangeDays(yearRange(2025))).toBe(365);
  });

  it("shiftRangeByYears shifts a year range back one year", () => {
    const prev = shiftRangeByYears(yearRange(2026), -1);
    expect(prev).toEqual(yearRange(2025));
  });

  it("shiftRangeByYears shifts a month range to the same month last year", () => {
    const prev = shiftRangeByYears(monthRange(2026, 6), -1);
    expect(prev).toEqual(monthRange(2025, 6));
  });

  it("shiftRangeByYears preserves a custom span's day boundaries", () => {
    const range = {
      start: new Date("2026-06-15T00:00:00.000Z"),
      end: new Date("2026-06-20T00:00:00.000Z"),
    };
    expect(shiftRangeByYears(range, -1)).toEqual({
      start: new Date("2025-06-15T00:00:00.000Z"),
      end: new Date("2025-06-20T00:00:00.000Z"),
    });
  });

  it("precedingRange returns the equal-length span immediately before", () => {
    const range = {
      start: new Date("2026-06-15T00:00:00.000Z"),
      end: new Date("2026-06-20T00:00:00.000Z"), // 5 days
    };
    expect(precedingRange(range)).toEqual({
      start: new Date("2026-06-10T00:00:00.000Z"),
      end: new Date("2026-06-15T00:00:00.000Z"),
    });
  });
});

describe("allocatedRoomNights", () => {
  const range = monthRange(2024, 1); // Jan 2024
  it("counts a fully-contained stay", () => {
    expect(allocatedRoomNights(rec({ arrivalDate: "2024-01-10", nights: 3 }), range)).toBe(3);
  });
  it("clips a stay that straddles the end boundary", () => {
    // arrive Jan 30, 4 nights → Jan 30, 31 in range (2), Feb 1,2 out.
    expect(allocatedRoomNights(rec({ arrivalDate: "2024-01-30", nights: 4 }), range)).toBe(2);
  });
  it("excludes a stay entirely outside", () => {
    expect(allocatedRoomNights(rec({ arrivalDate: "2024-02-05", nights: 2 }), range)).toBe(0);
  });
  it("multiplies by physical rooms", () => {
    expect(allocatedRoomNights(rec({ arrivalDate: "2024-01-10", nights: 2, physicalRooms: 2 }), range)).toBe(4);
  });
});

describe("performance", () => {
  it("computes occupancy, ADR and RevPAR with RevPAR = occupancy × ADR", () => {
    // BKDS has 18 rooms. Jan = 31 days → capacity 558 room-nights.
    const records = [
      rec({ arrivalDate: "2024-01-01", nights: 10, nightlyRate: 1_000_000 }),
      rec({ arrivalDate: "2024-01-05", nights: 5, nightlyRate: 3_000_000 }),
    ];
    const perf = performance(records, monthRange(2024, 1), "BKDS");
    expect(perf.capacityRoomNights).toBe(18 * 31);
    expect(perf.roomNights).toBe(15);
    expect(perf.roomRevenue).toBe(10 * 1_000_000 + 5 * 3_000_000);
    expect(perf.occupancy).toBeCloseTo(15 / 558, 10);
    expect(perf.adr).toBeCloseTo(25_000_000 / 15, 4);
    // RevPAR identity.
    expect(perf.revpar!).toBeCloseTo(perf.occupancy! * perf.adr!, 2);
  });
  it("aggregates across properties when no property is given", () => {
    const records = [
      rec({ propertyCode: "BKDS", arrivalDate: "2024-01-01", nights: 5 }),
      rec({ propertyCode: "BKV", arrivalDate: "2024-01-01", nights: 5 }),
    ];
    const perf = performance(records, monthRange(2024, 1));
    // capacity = (18 + 15) × 31 (only properties present in records).
    expect(perf.capacityRoomNights).toBe((18 + 15) * 31);
    expect(perf.roomNights).toBe(10);
  });
});

describe("arrivalsInRange", () => {
  it("filters by arrival date and property", () => {
    const records = [
      rec({ arrivalDate: "2024-01-15", nights: 1 }),
      rec({ arrivalDate: "2024-02-15", nights: 1 }),
      rec({ propertyCode: "BKV", arrivalDate: "2024-01-20", nights: 1 }),
    ];
    expect(arrivalsInRange(records, monthRange(2024, 1)).length).toBe(2);
    expect(arrivalsInRange(records, monthRange(2024, 1), "BKDS").length).toBe(1);
  });
});

describe("channelMix", () => {
  it("splits by channel with shares summing to 1", () => {
    const records = [
      rec({ arrivalDate: "2024-01-01", nights: 2, channel: "OTA" }),
      rec({ arrivalDate: "2024-01-02", nights: 2, channel: "OTA" }),
      rec({ arrivalDate: "2024-01-03", nights: 4, channel: "DIRECT", channelDetail: "Direct", agentName: "Walk In" }),
    ];
    const mix = channelMix(records, monthRange(2024, 1), "BKDS");
    const ota = mix.find((m) => m.channel === "OTA")!;
    const direct = mix.find((m) => m.channel === "DIRECT")!;
    expect(ota.roomNights).toBe(4);
    expect(direct.roomNights).toBe(4);
    expect(ota.share + direct.share).toBeCloseTo(1, 10);
  });
});

describe("lengthOfStay", () => {
  it("buckets by nights (reusing the shared LOS buckets)", () => {
    const records = [
      rec({ arrivalDate: "2024-01-01", nights: 1 }),
      rec({ arrivalDate: "2024-01-02", nights: 3 }),
      rec({ arrivalDate: "2024-01-03", nights: 9 }),
    ];
    const los = lengthOfStay(records, monthRange(2024, 1), "BKDS");
    expect(los.find((b) => b.bucket === "1")!.arrivals).toBe(1);
    expect(los.find((b) => b.bucket === "3")!.arrivals).toBe(1);
    expect(los.find((b) => b.bucket === "7+")!.arrivals).toBe(1);
  });
});

describe("bookingWindow", () => {
  it("computes coverage and bucket ADR only from rows with a booking date", () => {
    const records = [
      rec({ arrivalDate: "2024-01-20", nights: 1, leadTimeDays: 5, nightlyRate: 1_000_000 }),
      rec({ arrivalDate: "2024-01-21", nights: 1, leadTimeDays: 100, nightlyRate: 4_000_000 }),
      rec({ arrivalDate: "2024-01-22", nights: 1, leadTimeDays: null }), // no booking date
    ];
    const bw = bookingWindow(records, monthRange(2024, 1), "BKDS");
    expect(bw.total).toBe(3);
    expect(bw.withLeadTime).toBe(2);
    expect(bw.coverage).toBeCloseTo(2 / 3, 10);
    expect(bw.buckets.find((b) => b.key === "0-7")!.adr).toBe(1_000_000);
    expect(bw.buckets.find((b) => b.key === "91+")!.adr).toBe(4_000_000);
  });
});

describe("nationalityMix", () => {
  it("aggregates and ranks by room-nights", () => {
    const records = [
      rec({ arrivalDate: "2024-01-01", nights: 2, countryCode: "AU", countryName: "Australia" }),
      rec({ arrivalDate: "2024-01-02", nights: 5, countryCode: "FR", countryName: "France" }),
      rec({ arrivalDate: "2024-01-03", nights: 1, countryCode: "AU", countryName: "Australia" }),
    ];
    const mix = nationalityMix(records, monthRange(2024, 1), "BKDS");
    expect(mix[0]!.countryName).toBe("France"); // 5 > 3 room-nights
    expect(mix.find((m) => m.countryCode === "AU")!.roomNights).toBe(3);
  });
});

describe("dataQuality", () => {
  it("summarises unmapped codes, unknown nationality and lead-time coverage", () => {
    const records = [
      rec({ arrivalDate: "2024-01-01", nights: 1 }),
      rec({ arrivalDate: "2024-01-02", nights: 1, roomCode: "1BRWC", roomCodeMapped: false }),
      rec({ arrivalDate: "2024-01-03", nights: 1, countryCode: null, countryName: "Unknown" }),
      rec({ arrivalDate: "2024-01-04", nights: 1, leadTimeDays: 10 }),
    ];
    const dq = dataQuality(records);
    expect(dq.totalRecords).toBe(4);
    expect(dq.unmappedRoomCodes[0]).toMatchObject({ roomCode: "1BRWC", records: 1 });
    expect(dq.unknownNationality).toBe(1);
    expect(dq.leadTimeCoverage).toBeCloseTo(1 / 4, 10);
    expect(dq.dateRange.min).toBe("2024-01-01");
    expect(dq.dateRange.max).toBe("2024-01-04");
  });
});

describe("roomNightsByWeekday", () => {
  const range = monthRange(2024, 1); // Jan 2024; Jan 1 is a Monday

  function byLabel(stats: ReturnType<typeof roomNightsByWeekday>, label: string) {
    const s = stats.find((x) => x.label === label);
    if (!s) throw new Error(`no weekday ${label}`);
    return s;
  }

  it("allocates each night to its own weekday", () => {
    // Fri Jan 5 → Fri, Sat, Sun.
    const stats = roomNightsByWeekday([rec({ arrivalDate: "2024-01-05", nights: 3 })], range);
    expect(byLabel(stats, "Fri").roomNights).toBe(1);
    expect(byLabel(stats, "Sat").roomNights).toBe(1);
    expect(byLabel(stats, "Sun").roomNights).toBe(1);
    expect(byLabel(stats, "Mon").roomNights).toBe(0);
  });

  it("returns Monday-first order and flags Fri/Sat as weekend", () => {
    const stats = roomNightsByWeekday([rec({ arrivalDate: "2024-01-01", nights: 1 })], range);
    expect(stats.map((s) => s.label)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
    expect(byLabel(stats, "Fri").isWeekend).toBe(true);
    expect(byLabel(stats, "Sat").isWeekend).toBe(true);
    expect(byLabel(stats, "Sun").isWeekend).toBe(false);
    expect(byLabel(stats, "Mon").isWeekend).toBe(false);
  });

  it("counts revenue by nightly rate and room-nights by physical rooms", () => {
    // 1 night on Mon Jan 1, 2 physical rooms, rate 2,000,000.
    const stats = roomNightsByWeekday(
      [rec({ arrivalDate: "2024-01-01", nights: 1, physicalRooms: 2, nightlyRate: 2_000_000 })],
      range,
    );
    const mon = byLabel(stats, "Mon");
    expect(mon.roomNights).toBe(2);
    expect(mon.revenue).toBe(2_000_000);
    expect(mon.adr).toBe(1_000_000);
  });

  it("computes weekday occupancy against weekday capacity", () => {
    // Jan 2024 has 5 Mondays; BKDS has 18 rooms → 90 available room-nights.
    const stats = roomNightsByWeekday([rec({ arrivalDate: "2024-01-01", nights: 1 })], range);
    const mon = byLabel(stats, "Mon");
    expect(mon.capacityRoomNights).toBe(90);
    expect(mon.occupancy).toBeCloseTo(1 / 90, 6);
  });

  it("excludes nights outside the range", () => {
    // Arrive Jan 31, 3 nights → only Jan 31 is in January.
    const stats = roomNightsByWeekday([rec({ arrivalDate: "2024-01-31", nights: 3 })], range);
    expect(stats.reduce((s, x) => s + x.roomNights, 0)).toBe(1);
  });
});
