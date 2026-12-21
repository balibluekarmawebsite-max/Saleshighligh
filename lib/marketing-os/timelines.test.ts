import { describe, expect, it } from "vitest";

import {
  buildProjectTimelines,
  buildTimeline,
  projectInDateRange,
  timelineStateColor,
  timelineStepState,
  type ProjectTimelineRaw,
  type TimelineStep,
} from "@/lib/marketing-os/timelines";

const TODAY = "2026-12-10";

function step(p: Partial<TimelineStep> & { id: string }): TimelineStep {
  return {
    id: p.id,
    title: p.title ?? p.id,
    due: p.due ?? null,
    done: p.done ?? false,
    assignees: p.assignees ?? [],
  };
}

describe("timelineStepState", () => {
  it("is done when ticked, regardless of the date", () => {
    expect(
      timelineStepState(
        step({ id: "a", done: true, due: "2026-01-01" }),
        TODAY,
      ),
    ).toBe("done");
  });
  it("is overdue when not done and past its deadline", () => {
    expect(timelineStepState(step({ id: "a", due: "2026-12-09" }), TODAY)).toBe(
      "overdue",
    );
  });
  it("is pending when due today, in the future, or undated", () => {
    expect(timelineStepState(step({ id: "a", due: "2026-12-10" }), TODAY)).toBe(
      "pending",
    );
    expect(timelineStepState(step({ id: "a", due: "2026-12-20" }), TODAY)).toBe(
      "pending",
    );
    expect(timelineStepState(step({ id: "a", due: null }), TODAY)).toBe(
      "pending",
    );
  });
});

describe("timelineStateColor", () => {
  it("maps overdue→orange, pending→yellow, done→green", () => {
    expect(timelineStateColor("overdue")).toContain("orange");
    expect(timelineStateColor("pending")).toContain("yellow");
    expect(timelineStateColor("done")).toContain("green");
  });
});

describe("buildTimeline", () => {
  it("summarises done/overdue counts, %, and the soonest open deadline", () => {
    const t = buildTimeline(
      [
        step({ id: "plan", due: "2026-12-01", done: true }),
        step({ id: "cost", due: "2026-12-08" }), // overdue
        step({ id: "design", due: "2026-12-20" }), // pending (future)
        step({ id: "publish", due: "2026-12-15" }), // pending, sooner than design
      ],
      TODAY,
    );
    expect(t.total).toBe(4);
    expect(t.doneCount).toBe(1);
    expect(t.overdueCount).toBe(1);
    expect(t.donePct).toBe(25);
    // next open deadline is the soonest NOT-done step that still has a date
    // (the overdue cost step at 2026-12-08).
    expect(t.nextDue?.id).toBe("cost");
    expect(t.segments.map((s) => s.index)).toEqual([1, 2, 3, 4]);
    expect(t.segments[1]!.state).toBe("overdue");
    expect(t.segments[1]!.color).toContain("orange");
  });
  it("is empty-safe", () => {
    const t = buildTimeline([], TODAY);
    expect(t).toMatchObject({ total: 0, donePct: 0, nextDue: null });
  });
  it("picks the soonest open step when none are overdue", () => {
    const t = buildTimeline(
      [
        step({ id: "a", due: "2026-12-20" }),
        step({ id: "b", due: "2026-12-14" }),
      ],
      TODAY,
    );
    expect(t.nextDue?.id).toBe("b");
  });
});

describe("projectInDateRange", () => {
  const p = { createdAt: "2026-11-01", due: "2026-12-16" };
  it("matches everything when the range is open on both ends", () => {
    expect(projectInDateRange(p, { from: null, to: null })).toBe(true);
  });
  it("matches when the creation date is in range", () => {
    expect(
      projectInDateRange(p, { from: "2026-10-01", to: "2026-11-30" }),
    ).toBe(true);
  });
  it("matches when the deadline is in range (even if created earlier)", () => {
    expect(
      projectInDateRange(p, { from: "2026-12-01", to: "2026-12-31" }),
    ).toBe(true);
  });
  it("excludes a project whose created date and deadline both fall outside", () => {
    expect(
      projectInDateRange(p, { from: "2027-01-01", to: "2027-02-01" }),
    ).toBe(false);
  });
  it("treats a null deadline as not-in-range for the deadline test", () => {
    const q = { createdAt: "2026-11-01", due: null };
    expect(
      projectInDateRange(q, { from: "2026-12-01", to: "2026-12-31" }),
    ).toBe(false);
    expect(
      projectInDateRange(q, { from: "2026-10-01", to: "2026-11-30" }),
    ).toBe(true);
  });
});

describe("buildProjectTimelines", () => {
  const raw: ProjectTimelineRaw[] = [
    {
      projectId: "p1",
      name: "NYE Dinner",
      owner: "Dr. Dooms",
      unit: "Blue Karma Ubud",
      priority: "HIGH",
      status: "AT_RISK",
      createdAt: "2026-12-05",
      due: "2026-12-16",
      steps: [
        step({ id: "s1", due: "2026-12-08", done: true }),
        step({ id: "s2", due: "2026-12-12" }),
      ],
    },
    {
      projectId: "p2",
      name: "CNY Teaser",
      owner: "Agnes",
      unit: "Blue Karma Seminyak",
      priority: "MEDIUM",
      status: "ON_TRACK",
      createdAt: "2026-11-01",
      due: "2027-01-10",
      steps: [step({ id: "s3", due: "2027-01-05" })],
    },
  ];

  it("attaches a summary to each project and sorts by soonest next deadline", () => {
    const { timelines, total } = buildProjectTimelines(raw, TODAY);
    expect(total).toBe(2);
    expect(timelines.map((t) => t.projectId)).toEqual(["p1", "p2"]);
    expect(timelines[0]!.summary.donePct).toBe(50);
  });

  it("filters by owner", () => {
    const { timelines } = buildProjectTimelines(raw, TODAY, { owner: "Agnes" });
    expect(timelines.map((t) => t.projectId)).toEqual(["p2"]);
  });

  it("filters by a created/deadline date range", () => {
    // Only p1 was created or due inside December 2026.
    const { timelines } = buildProjectTimelines(raw, TODAY, {
      from: "2026-12-01",
      to: "2026-12-31",
    });
    expect(timelines.map((t) => t.projectId)).toEqual(["p1"]);
  });

  it("filters by assignee (match-any over the project's team)", () => {
    const withTeam: ProjectTimelineRaw[] = [
      { ...raw[0]!, assignees: ["Dewi", "Made"] },
      { ...raw[1]!, assignees: ["Agnes"] },
    ];
    const { timelines } = buildProjectTimelines(withTeam, TODAY, {
      assignee: "Made",
    });
    expect(timelines.map((t) => t.projectId)).toEqual(["p1"]);
  });

  it("matches a multi-unit project on any of its units, else falls back to unit", () => {
    const multi: ProjectTimelineRaw[] = [
      { ...raw[0]!, unit: "Botanist", units: ["Botanist", "Flying Bamboo"] },
      raw[1]!, // only `unit` set — legacy fallback
    ];
    // a secondary unit still matches the multi-unit project
    expect(
      buildProjectTimelines(multi, TODAY, { unit: "Flying Bamboo" }).timelines.map(
        (t) => t.projectId,
      ),
    ).toEqual(["p1"]);
    // the single-unit project still matches via the `unit` fallback
    expect(
      buildProjectTimelines(multi, TODAY, {
        unit: "Blue Karma Seminyak",
      }).timelines.map((t) => t.projectId),
    ).toEqual(["p2"]);
  });
});
