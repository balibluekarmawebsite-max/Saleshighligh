import { describe, expect, it } from "vitest";

import { dailyEmailSendDecision } from "@/lib/daily/email-schedule";

const base = {
  nowMinWita: 7 * 60 + 15, // 07:15
  latestSnapshotDate: "2026-12-09",
  yesterdayWita: "2026-12-10",
  alreadySentToday: false,
  guaranteeMinWita: 10 * 60, // 10:00
};

describe("dailyEmailSendDecision", () => {
  it("skips when the latest snapshot is older than yesterday (would send stale)", () => {
    // the real bug: 07:15, latest = Dec 9, should-cover Dec 10
    const d = dailyEmailSendDecision(base);
    expect(d.send).toBe(false);
    expect(d.reason).toContain("waiting for 2026-12-10");
  });

  it("sends once yesterday's snapshot has landed", () => {
    const d = dailyEmailSendDecision({
      ...base,
      latestSnapshotDate: "2026-12-10",
    });
    expect(d.send).toBe(true);
    expect(d.reason).toBe("fresh data");
  });

  it("sends when the snapshot is ahead of yesterday", () => {
    expect(
      dailyEmailSendDecision({ ...base, latestSnapshotDate: "2026-12-11" })
        .send,
    ).toBe(true);
  });

  it("does not send twice in a day", () => {
    const d = dailyEmailSendDecision({
      ...base,
      latestSnapshotDate: "2026-12-10",
      alreadySentToday: true,
    });
    expect(d.send).toBe(false);
    expect(d.reason).toBe("already sent today");
  });

  it("sends anyway once past the guarantee time, even if stale", () => {
    const d = dailyEmailSendDecision({
      ...base,
      nowMinWita: 10 * 60,
      latestSnapshotDate: "2026-12-09",
    });
    expect(d.send).toBe(true);
    expect(d.reason).toContain("guarantee time reached");
  });

  it("still skips a duplicate even past the guarantee time", () => {
    const d = dailyEmailSendDecision({
      ...base,
      nowMinWita: 11 * 60,
      latestSnapshotDate: "2026-12-09",
      alreadySentToday: true,
    });
    expect(d.send).toBe(false);
  });

  it("force bypasses every guard (manual re-send)", () => {
    const d = dailyEmailSendDecision({
      ...base,
      latestSnapshotDate: "2026-12-05",
      alreadySentToday: true,
      force: true,
    });
    expect(d.send).toBe(true);
    expect(d.reason).toBe("forced");
  });
});
