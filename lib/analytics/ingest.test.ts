import { describe, it, expect } from "vitest";

import {
  buildDate,
  canonicalRoomCode,
  classifyChannel,
  detectDateLocale,
  excelSerialToDate,
  mapHeaders,
  normalizeAgent,
  normalizeRoomCode,
  parseArrivalWorkbook,
  parseCellDate,
  parseDateParts,
  parseNumber,
  parseSheetName,
  toPropertyCode,
} from "./ingest";
import { UNMAPPED_ROOM_CODE } from "./constants";

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

describe("parseNumber", () => {
  it("passes through finite numbers", () => {
    expect(parseNumber(2668380)).toBe(2668380);
    expect(parseNumber(0)).toBe(0);
  });
  it("strips currency text and thousands separators", () => {
    expect(parseNumber("Rp 3.364.141")).toBe(3364141);
    expect(parseNumber("2,668,380")).toBe(2668380);
    expect(parseNumber("1,500,000.50")).toBe(1500000.5);
  });
  it("returns null for blanks / junk", () => {
    expect(parseNumber("")).toBeNull();
    expect(parseNumber(null)).toBeNull();
    expect(parseNumber("n/a")).toBeNull();
  });
});

describe("normalizeRoomCode", () => {
  it("upper-cases and strips whitespace", () => {
    expect(normalizeRoomCode(" 1b pvl ")).toBe("1BPVL");
    expect(normalizeRoomCode("1bsui")).toBe("1BSUI");
  });
});

describe("canonicalRoomCode", () => {
  it("keeps a known capacity code and marks it mapped", () => {
    expect(canonicalRoomCode("BKDS", "1BPVL")).toEqual({ code: "1BPVL", mapped: true, physicalRooms: 1 });
    expect(canonicalRoomCode("BKDU", "1bdgv")).toEqual({ code: "1BDGV", mapped: true, physicalRooms: 1 });
  });
  it("buckets an unknown code as UNMAPPED", () => {
    expect(canonicalRoomCode("BKDS", "1BRWC")).toEqual({ code: "1BRWC", mapped: false, physicalRooms: 1 });
    expect(canonicalRoomCode("BKV", "")).toEqual({ code: UNMAPPED_ROOM_CODE, mapped: false, physicalRooms: 1 });
  });
});

describe("normalizeAgent", () => {
  it("strips the trailing , T&T marker (any case/spacing)", () => {
    expect(normalizeAgent("Booking.com, T&T")).toBe("Booking.com");
    expect(normalizeAgent("BOOKING.COM , T&T")).toBe("BOOKING.COM");
    expect(normalizeAgent("Expedia  ,  t&t")).toBe("Expedia");
  });
  it("returns null for empty", () => {
    expect(normalizeAgent("")).toBeNull();
    expect(normalizeAgent(null)).toBeNull();
  });
});

describe("classifyChannel", () => {
  it("classifies OTAs with a brand detail", () => {
    expect(classifyChannel("Booking.com")).toEqual({ channel: "OTA", detail: "Booking.com" });
    expect(classifyChannel("Expedia")).toEqual({ channel: "OTA", detail: "Expedia" });
    expect(classifyChannel("AGODA")).toEqual({ channel: "OTA", detail: "Agoda" });
  });
  it("classifies direct and agent", () => {
    expect(classifyChannel("Walk In").channel).toBe("DIRECT");
    expect(classifyChannel("Blue Karma Website").channel).toBe("DIRECT");
    expect(classifyChannel("Some Random Travel Co").channel).toBe("AGENT");
    expect(classifyChannel("Unknown Company XYZ").channel).toBe("AGENT");
  });
  it("maps empty agent to OTHER", () => {
    expect(classifyChannel(null)).toEqual({ channel: "OTHER", detail: null });
  });
});

describe("parseSheetName", () => {
  it("handles old codes, year-first, 2-digit years, lower-case", () => {
    expect(parseSheetName("2023 JAN BKS ")).toEqual({ propertyCode: "BKDS", year: 2023, month: 1 });
    expect(parseSheetName("BKDU JUN,26")).toEqual({ propertyCode: "BKDU", year: 2026, month: 6 });
    expect(parseSheetName("Jan 2025 BKV")).toEqual({ propertyCode: "BKV", year: 2025, month: 1 });
    expect(parseSheetName("BKU OCT 2024")).toEqual({ propertyCode: "BKDU", year: 2024, month: 10 });
  });
  it("returns nulls when a token is missing", () => {
    expect(parseSheetName("2024  NOV 2024")).toEqual({ propertyCode: null, year: 2024, month: 11 });
  });
});

describe("excelSerialToDate", () => {
  it("converts the well-known 2024-01-01 serial", () => {
    expect(iso(excelSerialToDate(45292))).toBe("2024-01-01");
  });
  it("rejects non-positive serials", () => {
    expect(excelSerialToDate(0)).toBeNull();
    expect(excelSerialToDate(-5)).toBeNull();
  });
});

describe("parseDateParts / detectDateLocale / buildDate", () => {
  it("splits on / - .", () => {
    expect(parseDateParts("10/1/25")).toEqual({ a: 10, b: 1, c: 25 });
    expect(parseDateParts("2024-03-15")).toEqual({ a: 2024, b: 3, c: 15 });
  });
  it("detects locale from an unambiguous row (day > 12)", () => {
    expect(detectDateLocale(["13/01/2025", "05/02/2025"])).toBe("DMY");
    expect(detectDateLocale(["01/13/2025", "02/05/2025"])).toBe("MDY");
    expect(detectDateLocale(["05/06/2025"])).toBe("DMY"); // ambiguous → default DMY
  });
  it("builds dates honouring locale, ISO always Y/M/D", () => {
    expect(iso(buildDate({ a: 10, b: 1, c: 25 }, "DMY"))).toBe("2025-01-10");
    expect(iso(buildDate({ a: 10, b: 1, c: 25 }, "MDY"))).toBe("2025-10-01");
    expect(iso(buildDate({ a: 2024, b: 3, c: 15 }, "MDY"))).toBe("2024-03-15");
  });
  it("rejects impossible month/day", () => {
    expect(buildDate({ a: 30, b: 30, c: 25 }, "DMY")).toBeNull();
  });
});

describe("parseCellDate", () => {
  it("handles Date objects, Excel serials and strings", () => {
    expect(iso(parseCellDate(new Date(2025, 5, 15), "DMY"))).toBe("2025-06-15"); // local Date re-anchored
    expect(iso(parseCellDate(45292, "DMY"))).toBe("2024-01-01");
    expect(iso(parseCellDate("2024-03-15", "DMY"))).toBe("2024-03-15");
    expect(iso(parseCellDate("10/1/25", "MDY"))).toBe("2025-10-01");
  });
  it("returns null for blanks", () => {
    expect(parseCellDate("", "DMY")).toBeNull();
    expect(parseCellDate(null, "DMY")).toBeNull();
  });
});

describe("mapHeaders", () => {
  it("distinguishes Room Rate from Room Type and finds core fields", () => {
    const map = mapHeaders([
      "Reservation No",
      "Arrival",
      "Departure",
      "Nights",
      "Room Rate",
      "Room Type",
      "Nationality",
      "Agent",
      "Created",
      "Status",
    ]);
    expect(map.resno).toBe(0);
    expect(map.arrival).toBe(1);
    expect(map.departure).toBe(2);
    expect(map.nights).toBe(3);
    expect(map.rate).toBe(4);
    expect(map.roomtype).toBe(5);
    expect(map.nat).toBe(6);
    expect(map.agent).toBe(7);
    expect(map.booking).toBe(8);
    expect(map.status).toBe(9);
  });
});

describe("toPropertyCode", () => {
  it("narrows valid codes and rejects junk", () => {
    expect(toPropertyCode("bkds")).toBe("BKDS");
    expect(toPropertyCode("BKV")).toBe("BKV");
    expect(toPropertyCode("XXX")).toBeNull();
  });
});

describe("parseArrivalWorkbook — raw CSV feed (rawText)", () => {
  // VHP's Arrival Guest CSV uses DD/MM/YYYY. The decisive case is a date whose
  // day ≤ 12 (05/06/2026 = 5 June): read naively, SheetJS coerces it to 6 May.
  // rawText keeps the cell a string so the column's DMY locale (inferred from
  // the unambiguous 20/06/2026 row) governs every row.
  const csv = [
    "Reservation No,Arrival,Departure,Nights,Room Rate,Room Type,Nationality,Agent,Created,Status",
    "11855,05/06/2026,07/06/2026,2,3364141,1BSUI,GBR,Booking.com,19/05/2026,CheckedOut",
    "11856,20/06/2026,23/06/2026,3,2.500.000,1BDLX,AUS,Expedia,02/06/2026,Reserved",
  ].join("\n");

  it("parses DMY dates correctly (not mis-coerced to MDY)", () => {
    const res = parseArrivalWorkbook(Buffer.from(csv, "utf8"), { fallbackProperty: "BKDS", rawText: true });
    expect(res.records).toHaveLength(2);
    const [a, b] = res.records;
    // 05/06/2026 is 5 June — NOT 6 May (the naive-SheetJS bug this guards).
    expect(iso(a!.arrivalDate)).toBe("2026-06-05");
    expect(iso(a!.departureDate)).toBe("2026-06-07");
    expect(iso(b!.arrivalDate)).toBe("2026-06-20");
  });

  it("maps the rich analytics fields from the raw row", () => {
    const res = parseArrivalWorkbook(Buffer.from(csv, "utf8"), { fallbackProperty: "BKDS", rawText: true });
    const a = res.records[0]!;
    expect(a.propertyCode).toBe("BKDS");
    expect(a.reservationNumber).toBe("11855");
    expect(a.nights).toBe(2);
    expect(a.nightlyRate).toBe(3364141); // numeric string parsed
    expect(a.channel).toBe("OTA");
    expect(a.agentName).toBe("Booking.com");
    expect(a.countryCode).toBe("GB"); // GBR alpha-3 → alpha-2
    expect(a.reservationStatus).toBe("CheckedOut");
    // lead time = arrival − booking = 5 Jun − 19 May = 17 days.
    expect(iso(a.bookingDate)).toBe("2026-05-19");
    expect(a.leadTimeDays).toBe(17);
    // Indonesian thousands separators on the second row's rate.
    expect(res.records[1]!.nightlyRate).toBe(2500000);
  });

  it("drops every row when no property can be resolved (CSV sheet-name has no property token, no fallback)", () => {
    const res = parseArrivalWorkbook(Buffer.from(csv, "utf8"), { rawText: true });
    expect(res.records).toHaveLength(0);
  });
});
