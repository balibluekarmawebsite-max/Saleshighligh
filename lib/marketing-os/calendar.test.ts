import { describe, expect, it } from "vitest";

import {
  addMonth,
  coerceEventList,
  monthCells,
  monthLabel,
  normalizeEventDraft,
  parseLooseDate,
} from "@/lib/marketing-os/calendar";

describe("date helpers", () => {
  it("shifts months across year boundaries", () => {
    expect(addMonth("2026-12", 1)).toBe("2027-01");
    expect(addMonth("2026-01", -1)).toBe("2025-12");
    expect(addMonth("2026-06", 0)).toBe("2026-06");
  });

  it("labels a month", () => {
    expect(monthLabel("2026-12")).toBe("December 2026");
  });

  it("builds a padded month grid (Dec 2026 starts on Tuesday)", () => {
    const cells = monthCells("2026-12");
    expect(cells.length % 7).toBe(0);
    // Dec 1 2026 is a Tuesday → two leading blanks (Sun, Mon).
    expect(cells[0]!.ymd).toBeNull();
    expect(cells[2]!.ymd).toBe("2026-12-01");
    const days = cells.filter((c) => c.day !== null);
    expect(days).toHaveLength(31);
    expect(days[30]!.ymd).toBe("2026-12-31");
  });
});

describe("parseLooseDate", () => {
  it("accepts ISO", () => {
    expect(parseLooseDate("2026-12-05", 2026)).toBe("2026-12-05");
    expect(parseLooseDate("2026-13-05", 2026)).toBeNull();
  });
  it("accepts Indonesian day-first D/M/Y", () => {
    expect(parseLooseDate("5/12/2026", 2026)).toBe("2026-12-05");
    expect(parseLooseDate("05-01-26", 2026)).toBe("2026-01-05");
  });
  it("accepts month-name forms and fills the year", () => {
    expect(parseLooseDate("Dec 5", 2026)).toBe("2026-12-05");
    expect(parseLooseDate("5 December 2027", 2026)).toBe("2027-12-05");
    expect(parseLooseDate("December 25, 2026", 2026)).toBe("2026-12-25");
  });
  it("rejects nonsense", () => {
    expect(parseLooseDate("someday", 2026)).toBeNull();
    expect(parseLooseDate("", 2026)).toBeNull();
  });
});

describe("normalizeEventDraft", () => {
  it("requires a title and a valid date; defaults the type", () => {
    expect(normalizeEventDraft({ title: "", date: "2026-12-05" })).toBeNull();
    expect(normalizeEventDraft({ title: "x", date: "nope" })).toBeNull();
    expect(
      normalizeEventDraft({
        title: "Launch",
        date: "2026-12-05",
        type: "campaign",
      }),
    ).toEqual({
      date: "2026-12-05",
      type: "CAMPAIGN",
      title: "Launch",
      unit: null,
      notes: null,
    });
  });
  it("falls back to EVENT for an unknown type and trims blanks to null", () => {
    expect(
      normalizeEventDraft({
        title: "x",
        date: "2026-12-05",
        type: "weird",
        unit: "  ",
      }),
    ).toEqual({
      date: "2026-12-05",
      type: "EVENT",
      title: "x",
      unit: null,
      notes: null,
    });
  });
});

describe("coerceEventList", () => {
  it("reads an array, maps type aliases, fills the ref year, drops bad rows", () => {
    const out = coerceEventList(
      [
        { date: "Dec 5", type: "influencer visit", title: "@baligram" },
        { date: "2026-12-25", category: "public holiday", name: "Christmas" },
        { date: "bad", title: "skip me" },
        { date: "2026-12-10", title: "" },
        {
          day: "28/12/2026",
          type: "promo",
          event: "NYE teaser",
          unit: "Hotels",
        },
      ],
      2026,
    );
    expect(out).toHaveLength(3);
    expect(out[0]).toMatchObject({
      date: "2026-12-05",
      type: "INFLUENCER",
      title: "@baligram",
    });
    expect(out[1]).toMatchObject({
      date: "2026-12-25",
      type: "HOLIDAY",
      title: "Christmas",
    });
    expect(out[2]).toMatchObject({
      date: "2026-12-28",
      type: "CAMPAIGN",
      title: "NYE teaser",
      unit: "Hotels",
    });
  });

  it("reads a wrapped {events:[…]} object", () => {
    const out = coerceEventList(
      { events: [{ date: "2026-12-01", type: "content", title: "Reel" }] },
      2026,
    );
    expect(out).toEqual([
      {
        date: "2026-12-01",
        type: "CONTENT",
        title: "Reel",
        unit: null,
        notes: null,
      },
    ]);
  });

  it("returns [] for junk", () => {
    expect(coerceEventList(null, 2026)).toEqual([]);
    expect(coerceEventList("nope", 2026)).toEqual([]);
  });
});
