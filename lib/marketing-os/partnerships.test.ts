import { describe, expect, it } from "vitest";

import {
  buildPartnershipView,
  normalizePartnershipDraft,
  validityBadge,
  type PartnershipRow,
} from "@/lib/marketing-os/partnerships";

const TODAY = "2026-12-22";

describe("normalizePartnershipDraft", () => {
  it("requires a partner name and falls back the title to it", () => {
    expect(normalizePartnershipDraft({ partnerName: "" })).toBeNull();
    const d = normalizePartnershipDraft({ partnerName: "Baligram" });
    expect(d).toMatchObject({
      partnerName: "Baligram",
      title: "Baligram",
      type: "OTHER",
      status: "ACTIVE",
      units: [],
      assigneeIds: [],
    });
  });

  it("resolves loose type/status, cleans units, keeps contact + dates", () => {
    const d = normalizePartnershipDraft({
      partnerName: "Mews",
      title: "Booking engine",
      type: "media / pr",
      status: "on hold",
      units: ["Hotels", "hotels", " BKDS "],
      assigneeIds: ["u1", 2, "u3"],
      contactEmail: "sales@mews.com",
      validFrom: "2026-01-01",
      validUntil: "2026-12-31",
    });
    expect(d).toMatchObject({
      type: "MEDIA_PR",
      status: "ON_HOLD",
      units: ["Hotels", "BKDS"],
      assigneeIds: ["u1", "u3"],
      contactEmail: "sales@mews.com",
      validFrom: "2026-01-01",
      validUntil: "2026-12-31",
    });
  });

  it("drops an end date that is before the start", () => {
    const d = normalizePartnershipDraft({
      partnerName: "X",
      validFrom: "2026-06-01",
      validUntil: "2026-01-01",
    });
    expect(d?.validFrom).toBe("2026-06-01");
    expect(d?.validUntil).toBeNull();
  });
});

describe("validityBadge", () => {
  it("flags upcoming / ongoing / none / active / expiring / expired", () => {
    expect(
      validityBadge({ validFrom: "2027-01-01", validUntil: "2027-06-01" }, TODAY)
        .key,
    ).toBe("upcoming");
    expect(
      validityBadge({ validFrom: "2026-01-01", validUntil: null }, TODAY).key,
    ).toBe("active"); // ongoing, no end
    expect(
      validityBadge({ validFrom: null, validUntil: null }, TODAY).key,
    ).toBe("none");
    expect(
      validityBadge({ validFrom: null, validUntil: "2027-06-01" }, TODAY).key,
    ).toBe("active");
    const soon = validityBadge(
      { validFrom: null, validUntil: "2026-12-30" },
      TODAY,
    );
    expect(soon.key).toBe("expiring");
    expect(soon.daysLeft).toBe(8);
    expect(
      validityBadge({ validFrom: null, validUntil: "2026-12-10" }, TODAY).key,
    ).toBe("expired");
  });
});

function row(p: Partial<PartnershipRow> & { id: string }): PartnershipRow {
  return {
    id: p.id,
    partnerName: p.partnerName ?? `Partner ${p.id}`,
    title: p.title ?? "Untitled",
    type: p.type ?? "OTHER",
    status: p.status ?? "ACTIVE",
    units: p.units ?? [],
    assigneeIds: p.assigneeIds ?? [],
    assignees: p.assignees ?? [],
    contactName: p.contactName ?? null,
    contactEmail: p.contactEmail ?? null,
    contactPhone: p.contactPhone ?? null,
    link: p.link ?? null,
    description: p.description ?? null,
    validFrom: p.validFrom ?? null,
    validUntil: p.validUntil ?? null,
    createdAt: p.createdAt ?? "2026-12-01",
    agreement: p.agreement ?? null,
    files: p.files ?? [],
  };
}

const AGREEMENT = {
  id: "a1",
  isAgreement: true,
  kind: "FILE" as const,
  url: "/x.pdf",
  name: "MOU.pdf",
  mime: "application/pdf",
  uploadedBy: null,
  createdAt: "2026-12-01",
};

describe("buildPartnershipView", () => {
  const rows = [
    row({
      id: "p1",
      status: "ACTIVE",
      validUntil: "2026-12-30",
      units: ["Hotels"],
      assignees: ["Agnes"],
    }), // expiring, no agreement
    row({
      id: "p2",
      status: "ACTIVE",
      validUntil: "2026-12-10",
      agreement: AGREEMENT,
      units: ["Spa"],
      assignees: ["Dewi"],
    }), // expired, has agreement
    row({ id: "p3", status: "ACTIVE", validUntil: "2027-06-01", agreement: AGREEMENT }), // active
    row({ id: "p4", status: "ENDED", validUntil: "2026-12-05" }), // expired but ENDED
    row({ id: "p5", status: "DRAFT" }), // no dates
  ];

  it("counts, alerts (expiry order), and stable facets", () => {
    const v = buildPartnershipView(rows, TODAY);
    expect(v.counts).toEqual({
      total: 5,
      active: 1,
      expiring: 1,
      expired: 2,
      missingAgreement: 1,
    });
    // Alerts exclude the ENDED one, soonest (most negative) first.
    expect(v.alerts.map((p) => p.id)).toEqual(["p2", "p1"]);
    expect(v.units).toEqual(["Hotels", "Spa"]);
    expect(v.assignees).toEqual(["Agnes", "Dewi"]);
  });

  it("filters by type/unit/status/assignee/search and sorts by expiry", () => {
    const only = buildPartnershipView(rows, TODAY, { unit: "Spa" });
    expect(only.items.map((p) => p.id)).toEqual(["p2"]);
    // facets stay full regardless of the active filter
    expect(only.units).toEqual(["Hotels", "Spa"]);

    const active = buildPartnershipView(rows, TODAY, { status: "ACTIVE" });
    // p2 (expired) sorts before p1 (expiring) before p3 (far out)
    expect(active.items.map((p) => p.id)).toEqual(["p2", "p1", "p3"]);
  });
});
