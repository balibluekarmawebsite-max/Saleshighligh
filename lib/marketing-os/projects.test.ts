import { describe, expect, it } from "vitest";

import {
  byDue,
  clampProgress,
  coerceProjectList,
  computeAutoProgress,
  groupColumns,
  normalizeProjectDraft,
  normalizeTaskDraft,
  progressColor,
  resolvePriority,
  resolveStage,
  resolveStatus,
  type MarketingProjectRow,
} from "@/lib/marketing-os/projects";

describe("computeAutoProgress", () => {
  it("is done/total rounded, 0 when empty", () => {
    expect(computeAutoProgress([])).toBe(0);
    expect(
      computeAutoProgress([{ done: true }, { done: false }, { done: false }]),
    ).toBe(33);
    expect(computeAutoProgress([{ done: true }, { done: true }])).toBe(100);
  });
});

describe("normalizeTaskDraft", () => {
  it("requires a title, validates due, trims the legacy single assignee", () => {
    expect(normalizeTaskDraft({ title: "  " })).toBeNull();
    expect(
      normalizeTaskDraft({
        title: "Shoot",
        assignee: " Dewi ",
        due: "2026-12-10",
      }),
    ).toEqual({
      title: "Shoot",
      assignees: ["Dewi"],
      due: "2026-12-10",
    });
    expect(normalizeTaskDraft({ title: "x", due: "bad" })?.due).toBeNull();
  });
  it("accepts multiple assignees, trimming + de-duplicating them", () => {
    expect(
      normalizeTaskDraft({
        title: "Shoot",
        assignees: [" Dewi ", "Agnes", "dewi", ""],
      }),
    ).toEqual({ title: "Shoot", assignees: ["Dewi", "Agnes"], due: null });
  });
});

describe("progressColor", () => {
  it("is yellow below 50, orange 50–79, green 80+", () => {
    expect(progressColor(0)).toContain("yellow");
    expect(progressColor(49)).toContain("yellow");
    expect(progressColor(50)).toContain("orange");
    expect(progressColor(79)).toContain("orange");
    expect(progressColor(80)).toContain("green");
    expect(progressColor(100)).toContain("green");
  });
});

describe("field resolvers", () => {
  it("resolves priority with aliases, default MEDIUM", () => {
    expect(resolvePriority("High")).toBe("HIGH");
    expect(resolvePriority("urgent")).toBe("HIGH");
    expect(resolvePriority("low")).toBe("LOW");
    expect(resolvePriority("whatever")).toBe("MEDIUM");
  });
  it("resolves status with aliases, default ON_TRACK", () => {
    expect(resolveStatus("On track")).toBe("ON_TRACK");
    expect(resolveStatus("at-risk")).toBe("AT_RISK");
    expect(resolveStatus("Blocked")).toBe("BLOCKED");
    expect(resolveStatus("done")).toBe("DONE");
    expect(resolveStatus("")).toBe("ON_TRACK");
  });
  it("matches a canonical stage, else keeps a title-cased custom one", () => {
    expect(resolveStage("design")).toBe("Design");
    expect(resolveStage("  reporting ")).toBe("Reporting");
    expect(resolveStage("photoshoot")).toBe("Photoshoot");
    expect(resolveStage("")).toBe("Brief");
  });
  it("clamps progress to 0–100 integers", () => {
    expect(clampProgress("55")).toBe(55);
    expect(clampProgress(140)).toBe(100);
    expect(clampProgress(-5)).toBe(0);
    expect(clampProgress("x")).toBe(0);
  });
});

describe("normalizeProjectDraft", () => {
  it("requires a name and validates the due date", () => {
    expect(normalizeProjectDraft({ name: "" })).toBeNull();
    expect(
      normalizeProjectDraft({ name: "X", due: "not-a-date" })?.due,
    ).toBeNull();
    expect(
      normalizeProjectDraft({
        name: "NYE Gala",
        priority: "High",
        status: "At risk",
        stage: "Design",
        progress: "55",
        due: "2026-12-20",
        unit: "Hotels",
        owner: "Agnes",
      }),
    ).toEqual({
      name: "NYE Gala",
      unit: "Hotels",
      units: ["Hotels"],
      owner: "Agnes",
      priority: "HIGH",
      stage: "Design",
      status: "AT_RISK",
      progress: 55,
      autoProgress: false,
      assigneeIds: [],
      due: "2026-12-20",
      notes: null,
    });
  });
});

describe("coerceProjectList", () => {
  it("reads an array, loose dates and aliases, drops nameless rows", () => {
    const out = coerceProjectList(
      [
        {
          project: "Spa Reset",
          assignee: "Dewi",
          priority: "high",
          status: "on track",
          stage: "Live",
          percent: 80,
          due: "10 Dec",
        },
        { title: "", owner: "x" },
        {
          name: "Menu Shoot",
          unit: "Restaurants",
          due: "20/12/2026",
          health: "blocked",
        },
      ],
      2026,
    );
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({
      name: "Spa Reset",
      owner: "Dewi",
      priority: "HIGH",
      status: "ON_TRACK",
      progress: 80,
      due: "2026-12-10",
    });
    expect(out[1]).toMatchObject({
      name: "Menu Shoot",
      unit: "Restaurants",
      status: "BLOCKED",
      due: "2026-12-20",
    });
  });
  it("reads a wrapped {projects:[…]} object and returns [] for junk", () => {
    expect(coerceProjectList({ projects: [{ name: "A" }] }, 2026)).toHaveLength(
      1,
    );
    expect(coerceProjectList(null, 2026)).toEqual([]);
  });
});

function row(
  p: Partial<MarketingProjectRow> & { id: string; name: string },
): MarketingProjectRow {
  return {
    unit: null,
    units: [],
    owner: null,
    priority: "MEDIUM",
    stage: "Brief",
    status: "ON_TRACK",
    progress: 0,
    autoProgress: false,
    assigneeIds: [],
    due: null,
    notes: null,
    archivedAt: null,
    archivedBy: null,
    deletedAt: null,
    deletedBy: null,
    taskCount: 0,
    doneCount: 0,
    ...p,
  };
}

describe("groupColumns", () => {
  const projects = [
    row({
      id: "1",
      name: "A",
      status: "ON_TRACK",
      stage: "Design",
      owner: "Agnes",
    }),
    row({
      id: "2",
      name: "B",
      status: "BLOCKED",
      stage: "Design",
      owner: "Dewi",
    }),
    row({ id: "3", name: "C", status: "ON_TRACK", stage: "Live", owner: null }),
  ];
  it("groups by status into the four fixed columns", () => {
    const cols = groupColumns(projects, "status");
    expect(cols.map((c) => c.key)).toEqual([
      "ON_TRACK",
      "AT_RISK",
      "BLOCKED",
      "DONE",
    ]);
    expect(cols[0]!.items.map((p) => p.id)).toEqual(["1", "3"]);
    expect(cols[2]!.items.map((p) => p.id)).toEqual(["2"]);
  });
  it("groups by stage showing all pipeline columns", () => {
    const cols = groupColumns(projects, "stage");
    expect(cols).toHaveLength(11);
    expect(cols.find((c) => c.key === "Design")!.items).toHaveLength(2);
  });
  it("groups by owner with an Unassigned column", () => {
    const cols = groupColumns(projects, "owner");
    expect(cols.map((c) => c.label)).toEqual(["Agnes", "Dewi", "Unassigned"]);
  });
});

describe("byDue", () => {
  it("orders dated before undated, soonest first", () => {
    const list = [
      row({ id: "1", name: "late", due: "2026-12-20" }),
      row({ id: "2", name: "none" }),
      row({ id: "3", name: "soon", due: "2026-12-01" }),
    ];
    expect([...list].sort(byDue).map((p) => p.id)).toEqual(["3", "1", "2"]);
  });
});
