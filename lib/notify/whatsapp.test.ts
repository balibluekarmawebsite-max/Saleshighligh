import { describe, expect, it } from "vitest";

import { normalizeE164 } from "@/lib/notify/whatsapp";

describe("normalizeE164", () => {
  it("keeps a well-formed E.164 number", () => {
    expect(normalizeE164("+6281234567890")).toBe("+6281234567890");
  });

  it("strips spaces, dashes and parentheses", () => {
    expect(normalizeE164("+62 812-3456-7890")).toBe("+6281234567890");
    expect(normalizeE164("+1 (415) 555-2671")).toBe("+14155552671");
  });

  it("maps a local trunk 0 to the default country (62)", () => {
    expect(normalizeE164("081234567890")).toBe("+6281234567890");
  });

  it("respects an explicit default country for local numbers", () => {
    expect(normalizeE164("08123456789", "44")).toBe("+448123456789");
  });

  it("treats a 00 international prefix as +", () => {
    expect(normalizeE164("006281234567890")).toBe("+6281234567890");
  });

  it("prefixes bare country-code digits with +", () => {
    expect(normalizeE164("6281234567890")).toBe("+6281234567890");
  });

  it("rejects empty, nullish, junk or too-short input", () => {
    expect(normalizeE164("")).toBeNull();
    expect(normalizeE164(null)).toBeNull();
    expect(normalizeE164(undefined)).toBeNull();
    expect(normalizeE164("not a number")).toBeNull();
    expect(normalizeE164("+123")).toBeNull();
  });
});
