// @vitest-environment node
import { describe, expect, it } from "vitest";
import { openSession, sealSession } from "./session";

const v = { email: "client@example.test", name: "Client", role: "client" as const, via: "dev" as const };

describe("session cookie", () => {
  it("round-trips a viewer", () => {
    expect(openSession(sealSession(v, Date.now(), "k"), Date.now(), "k")).toEqual(v);
  });
  it("refuses a tampered or foreign cookie", () => {
    const s = sealSession(v, Date.now(), "k");
    const [data, mac] = s.split(".");
    const forged = Buffer.from(JSON.stringify({ ...v, role: "team", exp: 9e9 })).toString("base64url");
    expect(openSession(`${forged}.${mac}`, Date.now(), "k")).toBeUndefined();
    expect(openSession(`${data}.${mac}`, Date.now(), "other")).toBeUndefined();
  });
  it("expires", () => {
    const s = sealSession(v, 0, "k");
    expect(openSession(s, 13 * 3600 * 1000, "k")).toBeUndefined();
  });
});
