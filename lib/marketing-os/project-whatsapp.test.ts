import { describe, expect, it } from "vitest";

import { buildProjectWhatsAppVariables } from "@/lib/marketing-os/project-whatsapp";

describe("buildProjectWhatsAppVariables", () => {
  it("maps project fields to template variables by index", () => {
    const vars = buildProjectWhatsAppVariables(
      {
        name: "Launch deck",
        owner: "Billy",
        priority: "HIGH",
        due: new Date("2026-12-31T00:00:00Z"),
      },
      "https://dashboard.example.com/marketing-os/projects",
    );
    expect(vars).toEqual({
      "1": "Launch deck",
      "2": "Billy",
      "3": "High",
      "4": "2026-12-31",
      "5": "https://dashboard.example.com/marketing-os/projects",
    });
  });

  it("falls back for a missing owner, due date and link", () => {
    const vars = buildProjectWhatsAppVariables(
      { name: "Untitled", owner: null, priority: "MEDIUM", due: null },
      "",
    );
    expect(vars["2"]).toBe("—");
    expect(vars["3"]).toBe("Medium");
    expect(vars["4"]).toBe("—");
    expect(vars["5"]).toBe("the Project Database");
  });

  it("trims a whitespace-only owner to the dash fallback", () => {
    const vars = buildProjectWhatsAppVariables(
      { name: "X", owner: "   ", priority: "LOW", due: null },
      "https://x/y",
    );
    expect(vars["2"]).toBe("—");
  });
});
