import { describe, expect, it } from "vitest";

import {
  bucketOf,
  buildDeadlineView,
  daysBetween,
  groupByBucket,
  relativeLabel,
  type RawDeadline,
} from "@/lib/marketing-os/deadlines";

function proj(over: Partial<RawDeadline> = {}): RawDeadline {
  return {
    key: over.key ?? "p1",
    kind: "project",
    taskId: null,
    title: "Project One",
    projectId: "p1",
    projectName: "Project One",
    unit: "Blue Karma Seminyak",
    owner: "Agnes",
    priority: "MEDIUM",
    status: "ON_TRACK",
    due: null,
    done: false,
    since: "2026-12-01",
    ...over,
  };
}

function task(over: Partial<RawDeadline> = {}): RawDeadline {
  return {
    key: over.key ?? "task:t1",
    kind: "task",
    taskId: over.taskId ?? "t1",
    title: "A task",
    projectId: "p1",
    projectName: "Project One",
    unit: "Blue Karma Seminyak",
    owner: "Made",
    priority: "HIGH",
    status: "ON_TRACK",
    due: null,
    done: false,
    since: null,
    ...over,
  };
}

const TODAY = "2026-12-08";

describe("date helpers", () => {
  it("daysBetween counts whole days, signed", () => {
    expect(daysBetween(TODAY, "2026-12-08")).toBe(0);
    expect(daysBetween(TODAY, "2026-12-09")).toBe(1);
    expect(daysBetween(TODAY, "2026-12-05")).toBe(-3);
  });

  it("relativeLabel reads naturally", () => {
    expect(relativeLabel(0)).toBe("Today");
    expect(relativeLabel(1)).toBe("Tomorrow");
    expect(relativeLabel(-1)).toBe("Yesterday");
    expect(relativeLabel(4)).toBe("in 4 days");
    expect(relativeLabel(-3)).toBe("3 days ago");
  });

  it("bucketOf splits overdue/today/week/later at the right edges", () => {
    expect(bucketOf(-1)).toBe("overdue");
    expect(bucketOf(0)).toBe("today");
    expect(bucketOf(7)).toBe("week");
    expect(bucketOf(8)).toBe("later");
  });
});

describe("buildDeadlineView", () => {
  it("buckets dated open items relative to today, soonest first", () => {
    const raw = [
      proj({ key: "p1", projectId: "p1", due: "2026-12-05" }), // overdue
      proj({ key: "p2", projectId: "p2", due: "2026-12-08" }), // today
      proj({ key: "p3", projectId: "p3", due: "2026-12-12" }), // week
      proj({ key: "p4", projectId: "p4", due: "2027-01-20" }), // later
    ];
    const v = buildDeadlineView(raw, TODAY);
    expect(v.counts).toMatchObject({
      overdue: 1,
      today: 1,
      week: 1,
      later: 1,
      total: 4,
    });
    expect(v.items.map((i) => i.projectId)).toEqual(["p1", "p2", "p3", "p4"]);
    expect(v.buckets[0]).toMatchObject({ key: "overdue" });
    expect(v.buckets[0]!.items[0]!.rel).toBe("3 days ago");
  });

  it("excludes done tasks and DONE projects, and undated items", () => {
    const raw = [
      task({ key: "task:t1", taskId: "t1", due: "2026-12-09", done: true }),
      proj({ key: "p2", projectId: "p2", due: "2026-12-09", status: "DONE" }),
      proj({ key: "p3", projectId: "p3", due: null }), // undated
      task({ key: "task:t4", taskId: "t4", due: "2026-12-09" }), // the only one
    ];
    const v = buildDeadlineView(raw, TODAY);
    expect(v.counts.total).toBe(1);
    expect(v.items[0]!.taskId).toBe("t4");
  });

  it("derives waiting-on-someone from BLOCKED / AT_RISK projects (blocked first)", () => {
    const raw = [
      proj({ key: "p1", projectId: "p1", status: "AT_RISK" }),
      proj({ key: "p2", projectId: "p2", status: "BLOCKED" }),
      proj({ key: "p3", projectId: "p3", status: "ON_TRACK" }),
      // a task on a blocked project is NOT itself a follow-up line
      task({ key: "task:t1", taskId: "t1", status: "BLOCKED" }),
    ];
    const v = buildDeadlineView(raw, TODAY);
    expect(v.counts.waiting).toBe(2);
    expect(v.waiting.map((w) => w.status)).toEqual(["BLOCKED", "AT_RISK"]);
  });

  it("filters by owner and unit but keeps facets from the full open set", () => {
    const raw = [
      proj({ key: "p1", projectId: "p1", due: "2026-12-09", owner: "Agnes" }),
      proj({
        key: "p2",
        projectId: "p2",
        due: "2026-12-10",
        owner: "Dewi",
        unit: "Mudara Spa",
      }),
    ];
    const all = buildDeadlineView(raw, TODAY);
    expect(all.owners).toEqual(["Agnes", "Dewi"]);
    expect(all.units).toEqual(["Blue Karma Seminyak", "Mudara Spa"]);

    const mine = buildDeadlineView(raw, TODAY, { owner: "Dewi" });
    expect(mine.counts.total).toBe(1);
    expect(mine.items[0]!.projectId).toBe("p2");
    // facets unchanged by the active filter
    expect(mine.owners).toEqual(["Agnes", "Dewi"]);
  });

  it("facets and filters by assignee (match-any over the project's team)", () => {
    const raw = [
      proj({
        key: "p1",
        projectId: "p1",
        due: "2026-12-09",
        assignees: ["Agnes", "Made"],
      }),
      proj({
        key: "p2",
        projectId: "p2",
        due: "2026-12-10",
        assignees: ["Dewi"],
      }),
      proj({ key: "p3", projectId: "p3", due: "2026-12-11", assignees: [] }),
    ];
    const all = buildDeadlineView(raw, TODAY);
    // distinct, sorted, drawn from every open item
    expect(all.assignees).toEqual(["Agnes", "Dewi", "Made"]);

    const made = buildDeadlineView(raw, TODAY, { assignee: "Made" });
    expect(made.items.map((i) => i.projectId)).toEqual(["p1"]);
    // the facet stays stable regardless of the active filter
    expect(made.assignees).toEqual(["Agnes", "Dewi", "Made"]);
  });

  it("matches a multi-unit project on any of its units", () => {
    const raw = [
      proj({
        key: "p1",
        projectId: "p1",
        due: "2026-12-09",
        unit: "Botanist",
        units: ["Botanist", "Flying Bamboo"],
      }),
      proj({
        key: "p2",
        projectId: "p2",
        due: "2026-12-10",
        unit: "Mudara Spa",
        units: ["Mudara Spa"],
      }),
    ];
    const all = buildDeadlineView(raw, TODAY);
    // the facet lists every unit across all projects' units arrays
    expect(all.units).toEqual(["Botanist", "Flying Bamboo", "Mudara Spa"]);

    // filtering on a secondary unit still matches the multi-unit project
    const fb = buildDeadlineView(raw, TODAY, { unit: "Flying Bamboo" });
    expect(fb.items.map((i) => i.projectId)).toEqual(["p1"]);
  });

  it("falls back to the single `unit` for the units facet when units is unset", () => {
    // Legacy rows (pre-migration) carry only `unit`; the facet still works.
    const raw = [proj({ key: "p1", projectId: "p1", due: "2026-12-09" })];
    const v = buildDeadlineView(raw, TODAY, { unit: "Blue Karma Seminyak" });
    expect(v.units).toEqual(["Blue Karma Seminyak"]);
    expect(v.items.map((i) => i.projectId)).toEqual(["p1"]);
  });

  it("groupByBucket returns the four buckets in order", () => {
    const raw = [proj({ key: "p1", projectId: "p1", due: "2026-12-05" })];
    const v = buildDeadlineView(raw, TODAY);
    const g = groupByBucket(v.items);
    expect(g.map((b) => b.key)).toEqual(["overdue", "today", "week", "later"]);
    expect(g[0]!.items).toHaveLength(1);
  });
});
