// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { proxyToIdp } from "./idp-proxy";

const env = { AUTHENTIK_URL: "http://idp:9000", APP_URL: "https://showroom.example.test" };

afterEach(() => vi.unstubAllGlobals());

describe("Authentik through the app's domain", () => {
  it("forwards sign-in paths with the app's host, keeping redirects and every cookie", async () => {
    const upstream = vi.fn(async (_url: string, init: RequestInit) => {
      const h = new Headers({ location: "https://showroom.example.test/if/flow/x/" });
      h.append("set-cookie", "authentik_session=a; Path=/");
      h.append("set-cookie", "authentik_csrf=b; Path=/");
      expect(new Headers(init.headers).get("x-forwarded-host")).toBe("showroom.example.test");
      expect(new Headers(init.headers).get("accept-encoding")).toBe("gzip, br");
      return new Response(null, { status: 302, headers: h });
    });
    vi.stubGlobal("fetch", upstream);
    const res = await proxyToIdp(
      new Request("http://10.0.0.5:3000/application/o/authorize/?client_id=showroom", { headers: { "accept-encoding": "gzip, br, zstd" } }),
      env,
    );
    expect(upstream.mock.calls[0]?.[0]).toBe("http://idp:9000/application/o/authorize/?client_id=showroom");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("https://showroom.example.test/if/flow/x/");
    expect(res.headers.getSetCookie()).toHaveLength(2);
  });

  it("forwards nothing outside Authentik's paths, or when Authentik is not configured", async () => {
    vi.stubGlobal("fetch", vi.fn());
    expect((await proxyToIdp(new Request("https://x.test/projects"), env)).status).toBe(404);
    expect((await proxyToIdp(new Request("https://x.test/if/flow/a/"), {})).status).toBe(404);
  });
});
