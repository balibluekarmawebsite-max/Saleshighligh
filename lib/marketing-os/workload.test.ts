import { describe, expect, it } from "vitest";

import {
  DEFAULT_CAPACITY,
  buildWorkload,
  utilisationTone,
  type LoadAtom,
  type TeamMemberInput,
} from "@/lib/marketing-os/workload";

const TODAY = "2026-12-08";

function taskAtom(over: Partial<LoadAtom> = {}): LoadAtom {
  return {
    person: "Agnes",
    kind: "task",
    weight: 2,
    projectId: "p1",
    projectName: "NYE Gala",
    title: "Task",
    unit: "Blue Karma Seminyak",
    due: null,
    priority: "MEDIUM",
    ...over,
  };
}

function projectAtom(over: Partial<LoadAtom> = {}): LoadAtom {
  return {
    person: "Agnes",
    kind: "project",
    weight: 0,
    projectId: "p1",
    projectName: "NYE Gala",
    title: "NYE Gala",
    unit: "Blue Karma Seminyak",
    due: null,
    priority: "HIGH",
    ...over,
  };
}

describe("utilisationTone", () => {
  it("over 100 is over, 85+ warn, else ok", () => {
    expect(utilisationTone(112)).toBe("over");
    expect(utilisationTone(100)).toBe("warn");
    expect(utilisationTone(85)).toBe("warn");
    expect(utilisationTone(84)).toBe("ok");
    expect(utilisationTone(0)).toBe("ok");
  });
});

describe("buildWorkload", () => {
  it("sums weighted load and computes utilisation against capacity", () => {
    const atoms = [
      taskAtom({ weight: 3, priority: "HIGH" }),
      taskAtom({ weight: 3, priority: "HIGH", projectId: "p2" }),
      taskAtom({ weight: 2, priority: "MEDIUM", projectId: "p3" }),
    ];
    const members: TeamMemberInput[] = [
      { name: "Agnes", role: "Lead", capacity: 10, active: true },
    ];
    const v = buildWorkload(atoms, members, TODAY);
    const agnes = v.members[0]!;
    expect(agnes.loadPoints).toBe(8);
    expect(agnes.openTasks).toBe(3);
    expect(agnes.projectsInvolved).toBe(3);
    expect(agnes.utilisation).toBe(80); // 8 / 10
    expect(agnes.tone).toBe("ok");
  });

  it("uses the default capacity when a person has no roster row", () => {
    const atoms = [
      taskAtom({ weight: 3 }),
      taskAtom({ weight: 3, projectId: "p2" }),
    ];
    const v = buildWorkload(atoms, [], TODAY);
    expect(v.members[0]!.capacity).toBe(DEFAULT_CAPACITY);
    expect(v.members[0]!.utilisation).toBe(50); // 6 / 12
  });

  it("flags over-capacity and counts team aggregates", () => {
    const atoms = [
      taskAtom({ person: "Agnes", weight: 3, projectId: "a1" }),
      taskAtom({ person: "Agnes", weight: 3, projectId: "a2" }),
      taskAtom({ person: "Agnes", weight: 3, projectId: "a3" }),
      taskAtom({ person: "Made", weight: 2, projectId: "m1" }),
    ];
    const members: TeamMemberInput[] = [
      { name: "Agnes", role: null, capacity: 6, active: true },
      { name: "Made", role: null, capacity: 10, active: true },
    ];
    const v = buildWorkload(atoms, members, TODAY);
    expect(v.team.people).toBe(2);
    expect(v.team.overCapacity).toBe(1); // Agnes 9/6 = 150%
    expect(v.team.openTasks).toBe(4);
    // sorted most-loaded first
    expect(v.members[0]!.name).toBe("Agnes");
    expect(v.members[0]!.utilisation).toBe(150);
  });

  it("collects unassigned tasks separately and counts overdue / due-soon", () => {
    const atoms = [
      taskAtom({ person: null, due: "2026-12-05" }), // unassigned + overdue
      taskAtom({ person: "Agnes", due: "2026-12-05" }), // overdue
      taskAtom({ person: "Agnes", due: "2026-12-10", projectId: "p2" }), // due soon
    ];
    const v = buildWorkload(atoms, [], TODAY);
    expect(v.unassigned.count).toBe(1);
    expect(v.unassigned.items[0]!.overdue).toBe(true);
    const agnes = v.members.find((m) => m.name === "Agnes")!;
    expect(agnes.overdue).toBe(1);
    expect(agnes.dueSoon).toBe(1);
  });

  it("shows active members with no load but hides inactive empty ones", () => {
    const members: TeamMemberInput[] = [
      { name: "Idle", role: "New hire", capacity: 12, active: true },
      { name: "Gone", role: null, capacity: 12, active: false },
    ];
    const v = buildWorkload([], members, TODAY);
    expect(v.members.map((m) => m.name)).toEqual(["Idle"]);
    expect(v.members[0]!.utilisation).toBe(0);
  });

  it("project atoms add ownership context but no load; unit filter scopes", () => {
    const atoms = [
      projectAtom({ person: "Agnes", projectId: "p1", unit: "Spa" }),
      taskAtom({ person: "Agnes", weight: 2, projectId: "p1", unit: "Spa" }),
      taskAtom({ person: "Agnes", weight: 3, projectId: "p9", unit: "Hotel" }),
    ];
    const all = buildWorkload(atoms, [], TODAY);
    expect(all.members[0]!.projectsOwned).toBe(1);
    expect(all.members[0]!.loadPoints).toBe(5); // 2 + 3, project adds 0
    expect(all.units).toEqual(["Hotel", "Spa"]);

    const spa = buildWorkload(atoms, [], TODAY, { unit: "Spa" });
    expect(spa.members[0]!.loadPoints).toBe(2); // only the Spa task
  });
});
