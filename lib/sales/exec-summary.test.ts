import { describe, expect, it } from "vitest";

import {
  coerceExecExtract,
  emptyExecForm,
  execRowsToForm,
  isExecExtractEmpty,
  normalizeExecForm,
  type ExecForm,
} from "@/lib/sales/exec-summary";

function form(
  partial: Partial<
    Record<string, { actual?: string; budget?: string; lastYear?: string }>
  >,
): ExecForm {
  const f = emptyExecForm();
  for (const [k, v] of Object.entries(partial)) {
    f[k as keyof ExecForm] = {
      actual: v?.actual ?? "",
      budget: v?.budget ?? "",
      lastYear: v?.lastYear ?? "",
    };
  }
  return f;
}

describe("normalizeExecForm", () => {
  it("converts occupancy percent to a 0–1 ratio and leaves IDR untouched", () => {
    const { rows } = normalizeExecForm(
      form({
        OCCUPANCY: { actual: "72.5", budget: "80" },
        ROOM_REVENUE: { actual: "1.850.000.000", budget: "2.000.000.000" },
      }),
    );
    const occ = rows.find((r) => r.department === "OCCUPANCY")!;
    expect(occ.actual).toBeCloseTo(0.725, 6);
    expect(occ.budget).toBeCloseTo(0.8, 6);
    const room = rows.find((r) => r.department === "ROOM_REVENUE")!;
    expect(room.actual).toBe(1_850_000_000);
    expect(room.budget).toBe(2_000_000_000);
  });

  it("requires both actual and budget; a half-filled line is skipped", () => {
    const { rows, skipped } = normalizeExecForm(
      form({
        ADR: { actual: "1850000" }, // no budget → skipped
        REVPAR: { actual: "1200000", budget: "1300000" },
      }),
    );
    expect(rows.map((r) => r.department)).toEqual(["REVPAR"]);
    expect(skipped).toContain("ADR");
  });

  it("ignores entirely blank lines without marking them skipped", () => {
    const { rows, skipped } = normalizeExecForm(emptyExecForm());
    expect(rows).toHaveLength(0);
    expect(skipped).toHaveLength(0);
  });

  it("treats last-year as optional", () => {
    const { rows } = normalizeExecForm(
      form({ FNB: { actual: "500000000", budget: "480000000" } }),
    );
    expect(rows[0]!.lastYear).toBeNull();
  });

  it("parses US-grouped last-year amounts", () => {
    const { rows } = normalizeExecForm(
      form({
        TOTAL_REVENUE: {
          actual: "3,000,000,000",
          budget: "3,200,000,000",
          lastYear: "2,750,000,000",
        },
      }),
    );
    expect(rows[0]!.lastYear).toBe(2_750_000_000);
  });
});

describe("execRowsToForm", () => {
  it("round-trips stored rows back to display units", () => {
    const { rows } = normalizeExecForm(
      form({
        OCCUPANCY: { actual: "72.5", budget: "80" },
        ADR: { actual: "1850000", budget: "1900000" },
      }),
    );
    const back = execRowsToForm(rows);
    expect(back.OCCUPANCY.actual).toBe("72.5");
    expect(back.OCCUPANCY.budget).toBe("80");
    expect(back.ADR.actual).toBe("1850000");
  });
});

describe("coerceExecExtract", () => {
  it("accepts readable labels, aliases and % signs", () => {
    const parsed = {
      Occupancy: { actual: "72.50%", budget: "80%" },
      "Room Revenue": { actual: "Rp 1.850.000.000", budget: "2.000.000.000" },
      "F & B": { actual: "500000000", budget: "480000000" },
    };
    const f = coerceExecExtract(parsed);
    expect(f.OCCUPANCY).toEqual({ actual: "72.5", budget: "80", lastYear: "" });
    expect(f.ROOM_REVENUE!.actual).toBe("1850000000");
    expect(f.FNB!.budget).toBe("480000000");
  });

  it("accepts canonical enum keys and last-year variants", () => {
    const f = coerceExecExtract({
      TOTAL_REVENUE: {
        actual: 3_000_000_000,
        budget: 3_200_000_000,
        last_year: 2_750_000_000,
      },
    });
    expect(f.TOTAL_REVENUE).toEqual({
      actual: "3000000000",
      budget: "3200000000",
      lastYear: "2750000000",
    });
  });

  it("drops unknown lines and reports emptiness", () => {
    expect(
      coerceExecExtract({ Nonsense: { actual: "1", budget: "2" } }),
    ).toEqual({});
    expect(isExecExtractEmpty(coerceExecExtract({}))).toBe(true);
    expect(
      isExecExtractEmpty(
        coerceExecExtract({ ADR: { actual: "1", budget: "2" } }),
      ),
    ).toBe(false);
  });
});
