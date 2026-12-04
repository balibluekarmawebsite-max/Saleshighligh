import { describe, expect, it } from "vitest";

import {
  countsByStatus,
  decisionToStatus,
  filterApprovals,
  isActionable,
  resolveType,
  sortApprovals,
  statusMeta,
  typeMeta,
  type ApprovalRow,
} from "@/lib/marketing-os/approvals";

function row(over: Partial<ApprovalRow> = {}): ApprovalRow {
  return {
    id: over.id ?? "a1",
    title: "A request",
    type: "Creative",
    submittedBy: "Agnes",
    unit: null,
    note: null,
    amount: null,
    link: null,
    dueDate: null,
    status: "PENDING",
    decidedBy: null,
    decidedAt: null,
    decisionNote: null,
    createdAt: "2026-12-05T00:00:00.000Z",
    ...over,
  };
}

describe("meta + resolvers", () => {
  it("resolves types from free text", () => {
    expect(resolveType("Budget")).toBe("Budget");
    expect(resolveType("AV vendor quote")).toBe("Vendor");
    expect(resolveType("campaign copy")).toBe("Copy");
    expect(resolveType("key visual")).toBe("Creative");
    expect(resolveType("misc")).toBe("Other");
  });
  it("maps a decision to a status", () => {
    expect(decisionToStatus("approve")).toBe("APPROVED");
    expect(decisionToStatus("changes")).toBe("CHANGES_REQUESTED");
    expect(decisionToStatus("reject")).toBe("REJECTED");
  });
  it("isActionable only for pending / changes requested", () => {
    expect(isActionable("PENDING")).toBe(true);
    expect(isActionable("CHANGES_REQUESTED")).toBe(true);
    expect(isActionable("APPROVED")).toBe(false);
    expect(isActionable("REJECTED")).toBe(false);
  });
  it("meta falls back safely", () => {
    expect(statusMeta("PENDING").label).toBe("Pending");
    expect(typeMeta("Nope").key).toBe("Other");
  });
});

describe("queue", () => {
  const rows = [
    row({ id: "a", status: "APPROVED", createdAt: "2026-12-01T00:00:00Z" }),
    row({ id: "b", status: "PENDING", createdAt: "2026-12-04T00:00:00Z" }),
    row({
      id: "c",
      status: "CHANGES_REQUESTED",
      createdAt: "2026-12-06T00:00:00Z",
    }),
    row({ id: "d", status: "PENDING", createdAt: "2026-12-07T00:00:00Z" }),
  ];

  it("counts by status", () => {
    expect(countsByStatus(rows)).toMatchObject({
      PENDING: 2,
      CHANGES_REQUESTED: 1,
      APPROVED: 1,
      REJECTED: 0,
    });
  });

  it("sorts action-needed first, newest within a status", () => {
    const sorted = sortApprovals(rows).map((r) => r.id);
    // pending (d newest, then b), then changes requested (c), then approved (a)
    expect(sorted).toEqual(["d", "b", "c", "a"]);
  });

  it("filters by status and type", () => {
    expect(
      filterApprovals(rows, { status: "PENDING" }).map((r) => r.id),
    ).toEqual(["b", "d"]);
    const typed = filterApprovals(
      [row({ id: "x", type: "Budget" }), row({ id: "y", type: "Vendor" })],
      { type: "Vendor" },
    );
    expect(typed.map((r) => r.id)).toEqual(["y"]);
  });
});
