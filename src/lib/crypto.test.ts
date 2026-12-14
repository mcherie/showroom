// @vitest-environment node
import { describe, expect, it } from "vitest";
import { decrypt, encrypt } from "./crypto";

describe("secret sealing", () => {
  it("round-trips and hides the value", () => {
    const sealed = encrypt("ghp_example", "k1");
    expect(sealed).not.toContain("ghp_example");
    expect(decrypt(sealed, "k1")).toBe("ghp_example");
  });
  it("refuses the wrong key", () => {
    expect(() => decrypt(encrypt("x", "k1"), "k2")).toThrow();
  });
});
