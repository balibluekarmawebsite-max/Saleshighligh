import { describe, expect, it } from "vitest";

import { generateCode, normalizeTargetUrl } from "./code";

describe("generateCode", () => {
  it("has the requested length and uses the safe alphabet", () => {
    const c = generateCode(8);
    expect(c).toHaveLength(8);
    expect(c).toMatch(/^[23456789abcdefghijkmnpqrstuvwxyz]+$/);
  });

  it("is practically unique across many draws", () => {
    const seen = new Set(Array.from({ length: 500 }, () => generateCode(8)));
    expect(seen.size).toBeGreaterThan(495);
  });
});

describe("normalizeTargetUrl", () => {
  it("keeps http/https and trims whitespace", () => {
    expect(normalizeTargetUrl("  https://example.com/x ")).toBe("https://example.com/x");
    expect(normalizeTargetUrl("http://a.co")).toBe("http://a.co/");
  });

  it("adds https:// when the scheme is missing", () => {
    expect(normalizeTargetUrl("example.com/menu")).toBe("https://example.com/menu");
  });

  it("rejects dangerous or malformed URLs", () => {
    expect(normalizeTargetUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeTargetUrl("data:text/html,<script>")).toBeNull();
    expect(normalizeTargetUrl("not a url")).toBeNull();
    expect(normalizeTargetUrl("")).toBeNull();
    expect(normalizeTargetUrl("localhost")).toBeNull();
  });
});
