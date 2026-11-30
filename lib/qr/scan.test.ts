import { describe, expect, it } from "vitest";

import { clientIp, hashIp, parseScan } from "./scan";

function headers(map: Record<string, string>) {
  const lower: Record<string, string> = {};
  for (const [k, v] of Object.entries(map)) lower[k.toLowerCase()] = v;
  return { get: (name: string) => lower[name.toLowerCase()] ?? null };
}

const CHROME_ANDROID =
  "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const CHROME_DESKTOP =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

describe("parseScan", () => {
  it("parses a real mobile scan (device, os, browser, country, referrer)", () => {
    const s = parseScan(
      headers({
        "user-agent": CHROME_ANDROID,
        "x-forwarded-for": "118.137.1.1, 10.0.0.1",
        referer: "https://www.instagram.com/p/abc",
      }),
    );
    expect(s.isBot).toBe(false);
    expect(s.deviceType).toBe("mobile");
    expect(s.browser).toMatch(/chrome/i);
    expect(s.os).toMatch(/android/i);
    expect(s.country).toBe("ID");
    expect(s.referrer).toBe("instagram.com");
    expect(s.ipHash).toHaveLength(32);
    expect(s.ipHash).not.toContain("118.137"); // never the raw IP
  });

  it("flags link-preview bots and empty UAs", () => {
    expect(parseScan(headers({ "user-agent": "facebookexternalhit/1.1" })).isBot).toBe(true);
    expect(parseScan(headers({ "user-agent": "WhatsApp/2.23" })).isBot).toBe(true);
    expect(parseScan(headers({ "user-agent": "Twitterbot/1.0" })).isBot).toBe(true);
    expect(parseScan(headers({ "user-agent": "" })).isBot).toBe(true);
  });

  it("prefers a proxy country header over the IP lookup", () => {
    const s = parseScan(
      headers({ "user-agent": CHROME_ANDROID, "cf-ipcountry": "SG", "x-forwarded-for": "8.8.8.8" }),
    );
    expect(s.country).toBe("SG");
  });

  it("falls back to desktop when the device type is unknown", () => {
    expect(parseScan(headers({ "user-agent": CHROME_DESKTOP })).deviceType).toBe("desktop");
  });
});

describe("clientIp", () => {
  it("prefers CF, then real-ip, then the first XFF hop", () => {
    expect(clientIp(headers({ "cf-connecting-ip": "1.1.1.1", "x-forwarded-for": "2.2.2.2" }))).toBe("1.1.1.1");
    expect(clientIp(headers({ "x-real-ip": "3.3.3.3" }))).toBe("3.3.3.3");
    expect(clientIp(headers({ "x-forwarded-for": "4.4.4.4, 5.5.5.5" }))).toBe("4.4.4.4");
    expect(clientIp(headers({}))).toBeNull();
  });
});

describe("hashIp", () => {
  it("is deterministic and never the raw IP", () => {
    expect(hashIp("9.9.9.9")).toBe(hashIp("9.9.9.9"));
    expect(hashIp("9.9.9.9")).not.toBe(hashIp("9.9.9.8"));
    expect(hashIp("9.9.9.9")).not.toContain("9.9.9.9");
    expect(hashIp(null)).toBeNull();
  });
});
