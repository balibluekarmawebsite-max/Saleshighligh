import { describe, expect, it } from "vitest";

import {
  coerceContentList,
  contentFacets,
  filterContent,
  groupByStage,
  normalizeContentDraft,
  platformMeta,
  resolvePlatform,
  resolveStage,
  type ContentItemRow,
} from "@/lib/marketing-os/content";

function item(over: Partial<ContentItemRow> = {}): ContentItemRow {
  return {
    id: over.id ?? "c1",
    title: "A post",
    platform: "Instagram",
    unit: "Hotels",
    owner: "Agnes",
    stage: "IDEA",
    format: null,
    publishDate: null,
    caption: null,
    link: null,
    ...over,
  };
}

describe("resolvers", () => {
  it("maps free-text stages", () => {
    expect(resolveStage("In Progress")).toBe("IN_PROGRESS");
    expect(resolveStage("wip")).toBe("IN_PROGRESS");
    expect(resolveStage("needs approval")).toBe("REVIEW");
    expect(resolveStage("queued")).toBe("SCHEDULED");
    expect(resolveStage("live")).toBe("PUBLISHED");
    expect(resolveStage("")).toBe("IDEA");
  });

  it("maps free-text platforms", () => {
    expect(resolvePlatform("IG reel")).toBe("Instagram");
    expect(resolvePlatform("FB")).toBe("Facebook");
    expect(resolvePlatform("YouTube Shorts")).toBe("YouTube");
    expect(resolvePlatform("our blog")).toBe("Blog");
    expect(resolvePlatform("Pinterest")).toBe("Other");
  });

  it("platformMeta falls back to Other", () => {
    expect(platformMeta("Instagram").label).toBe("Instagram");
    expect(platformMeta("Nope").key).toBe("Other");
  });
});

describe("normalize + coerce", () => {
  it("requires a title and resolves fields", () => {
    expect(normalizeContentDraft({ platform: "ig" })).toBeNull();
    const d = normalizeContentDraft({
      title: "NYE Reel",
      platform: "Instagram",
      stage: "scheduled",
      publishDate: "2026-12-31",
      unit: "Hotels",
      owner: "Agnes",
    })!;
    expect(d.stage).toBe("SCHEDULED");
    expect(d.publishDate).toBe("2026-12-31");
  });

  it("drops bad dates and coerces a loose list", () => {
    const list = coerceContentList([
      { title: "A", platform: "tiktok", publishDate: "soon" },
      { nope: true },
      { title: "B", stage: "review" },
    ]);
    expect(list).toHaveLength(2);
    expect(list[0]!.publishDate).toBeNull();
    expect(list[1]!.stage).toBe("REVIEW");
  });
});

describe("board + filters", () => {
  it("groups into the five stage columns in order, dated first", () => {
    const cols = groupByStage([
      item({ id: "a", stage: "REVIEW" }),
      item({ id: "b", stage: "IDEA", publishDate: "2026-12-10" }),
      item({ id: "c", stage: "IDEA", publishDate: "2026-12-01" }),
    ]);
    expect(cols.map((c) => c.key)).toEqual([
      "IDEA",
      "IN_PROGRESS",
      "REVIEW",
      "SCHEDULED",
      "PUBLISHED",
    ]);
    expect(cols[0]!.items.map((i) => i.id)).toEqual(["c", "b"]);
    expect(cols[2]!.items).toHaveLength(1);
  });

  it("filters by platform / unit / owner and builds facets", () => {
    const items = [
      item({ id: "a", platform: "Instagram", unit: "Hotels", owner: "Agnes" }),
      item({ id: "b", platform: "YouTube", unit: "Spa", owner: "Dewi" }),
    ];
    expect(
      filterContent(items, { platform: "YouTube" }).map((i) => i.id),
    ).toEqual(["b"]);
    const f = contentFacets(items);
    expect(f.units).toEqual(["Hotels", "Spa"]);
    expect(f.owners).toEqual(["Agnes", "Dewi"]);
  });
});
