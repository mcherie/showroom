// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { authorizeUrl, finishLogin, newLoginState, oidcConfig, safeNext, viewerFrom } from "./oidc";
import { appOrigin } from "./origin";

const env = {
  AUTHENTIK_URL: "http://authentik.ns.svc:9000/",
  AUTHENTIK_PUBLIC_URL: "https://auth.example.test",
  AUTHENTIK_CLIENT_ID: "showroom",
  AUTHENTIK_CLIENT_SECRET: "s3cret",
};

describe("Authentik sign-in", () => {
  it("is off until the URL, client id and secret are all set", () => {
    expect(oidcConfig({})).toBeUndefined();
    expect(oidcConfig({ AUTHENTIK_URL: "http://x" })).toBeUndefined();
    expect(oidcConfig(env)?.internalUrl).toBe("http://authentik.ns.svc:9000");
  });

  it("sends the browser to the public address with PKCE, never the secret", () => {
    const c = oidcConfig(env);
    if (!c) throw new Error("config");
    const s = newLoginState("/r/1");
    const u = new URL(authorizeUrl(c, s, "https://app.test/auth/callback"));
    expect(u.origin).toBe("https://auth.example.test");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("state")).toBe(s.state);
    expect(u.toString()).not.toContain("s3cret");
  });

  it("only returns to paths on this site", () => {
    expect(safeNext("/r/1?step=2")).toBe("/r/1?step=2");
    expect(safeNext("//evil.test")).toBe("/");
    expect(safeNext("https://evil.test")).toBe("/");
    expect(safeNext(null)).toBe("/");
  });

  it("makes members of the team group team, everyone else a client", () => {
    expect(viewerFrom({ email: "A@x.test", name: "A", groups: ["showroom-team"] }, "showroom-team")).toEqual({
      email: "a@x.test",
      name: "A",
      role: "team",
      via: "authentik",
    });
    expect(viewerFrom({ email: "c@x.test", groups: [] }, "showroom-team")?.role).toBe("client");
    expect(viewerFrom({ name: "no email" }, "showroom-team")).toBeUndefined();
  });

  it("swaps the code over the back channel and reads userinfo", async () => {
    const c = oidcConfig(env);
    if (!c) throw new Error("config");
    const fetcher = vi.fn(async (url: string | URL | Request) =>
      String(url).endsWith("/token/")
        ? Response.json({ access_token: "at" })
        : Response.json({ email: "client@example.test", name: "Sam", groups: [] }),
    );
    const v = await finishLogin(c, "code", "verifier", "https://app.test/auth/callback", fetcher as unknown as typeof fetch);
    expect(v).toMatchObject({ email: "client@example.test", role: "client" });
    expect(String(fetcher.mock.calls[0]?.[0])).toBe("http://authentik.ns.svc:9000/application/o/token/");
  });

  it("builds the app's own address from APP_URL or forwarded headers", () => {
    const req = new Request("http://10.0.0.5:3000/auth/login", { headers: { "x-forwarded-host": "app.example.test", "x-forwarded-proto": "https" } });
    expect(appOrigin(req, {})).toBe("https://app.example.test");
    expect(appOrigin(req, { APP_URL: "https://x.test/" })).toBe("https://x.test");
  });
});
