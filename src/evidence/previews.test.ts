import { markSameLooking, reasonNotSeen } from "./capture";
// @vitest-environment node
import { describe, expect, it } from "vitest";
import { GitHub } from "@/collector/github";
import { captureRecipeSchema } from "@/collector/projects";
import { actionNames, mayRequest } from "./look-only";
import { affectsScreen, PreviewFinder, previewUrl } from "./previews";

const sha = (c: string) => c.repeat(40);
const HEAD = sha("a"), BASE = sha("b"), FAR = sha("c"), NEAR = sha("d"), PROD = sha("e");

/** A stand-in GitHub: deployments, and the version of app.tsx at each commit. */
function github() {
  const version: Record<string, string> = { [HEAD]: "new", [BASE]: "old", [FAR]: "old", [NEAR]: "other", [PROD]: "old" };
  const deployments = [
    { id: 1, sha: HEAD, environment: "Preview", created_at: "2026-12-05T00:00:00Z" },
    { id: 2, sha: NEAR, environment: "Preview", created_at: "2026-12-05T01:00:00Z" },
    { id: 3, sha: PROD, environment: "Production", created_at: "2026-12-05T02:00:00Z" },
    { id: 4, sha: FAR, environment: "Preview", created_at: "2026-12-01T00:00:00Z" },
  ];
  const fetcher = (async (input: URL | string, init?: RequestInit) => {
    const u = new URL(input);
    if (u.pathname === "/graphql") {
      const { query, variables } = JSON.parse(String(init?.body));
      const at = /expression:"(\w+)"/.exec(query)?.[1] ?? "";
      expect(variables.e0).toBe(`${at}:app.tsx`);
      return Response.json({ data: { repository: { commit: { oid: at }, f0: { oid: version[at] } } } });
    }
    const status = /deployments\/(\d+)\/statuses/.exec(u.pathname);
    if (status) return Response.json([{ state: "inactive" }, { state: "success", environment_url: `https://build-${status[1]}.vercel.app` }]);
    if (u.pathname.includes("/compare/")) return Response.json({ merge_base_commit: { sha: BASE } });
    return Response.json(deployments); // like GitHub with a filter it does not know: everything
  }) as typeof fetch;
  return new PreviewFinder(new GitHub({ fetch: fetcher }), "o/r", "Preview");
}

describe("finding previews", () => {
  it("opens the preview of exactly the change's commit", async () => {
    expect(await github().forCommit(HEAD)).toEqual({ preview: { url: "https://build-1.vercel.app", sha: HEAD } });
    expect(await github().forCommit(sha("f"))).toHaveProperty("why");
    expect(await github().forCommit("")).toHaveProperty("why");
  });
  it("takes as 'before' the nearest preview with the same files, never another environment", async () => {
    expect(await github().before(HEAD, BASE, ["app.tsx", "app.test.tsx"])).toEqual({ preview: { url: "https://build-4.vercel.app", sha: FAR } });
  });
  it("passes over a 'before' build that no longer works, and says so", async () => {
    expect(await github().before(HEAD, BASE, ["app.tsx"], async () => "its server is gone")).toEqual({ why: "no build from before it still works: its server is gone" });
  });
  it("never opens a production deployment, even if asked for its commit", async () => {
    expect(await github().forCommit(PROD)).toHaveProperty("why");
  });
  it("accepts only Vercel preview addresses", () => {
    expect(previewUrl("https://x-team.vercel.app/a")).toBe("https://x-team.vercel.app");
    for (const bad of ["http://x.vercel.app", "https://vercel.app.evil.test", "https://app.example.com", "nope", undefined]) expect(previewUrl(bad)).toBeUndefined();
  });
  it("ignores files no screen is built from", () => {
    expect(["docs/a.md", "src/a.test.tsx", "CHANGELOG.md", "src/a.tsx"].filter(affectsScreen)).toEqual(["src/a.tsx"]);
  });
});

describe("looking without touching", () => {
  const base = "https://x.vercel.app";
  const may = (method: string, url: string, type = "fetch", action?: string) => mayRequest(base, { readOnlyPosts: ["/api/sign"], readOnlyActions: ["listOrders"] }, { method, url, type, action });
  it("blocks every write except the listed read-only addresses", () => {
    expect(may("GET", `${base}/a`)).toBe(true);
    expect(may("POST", `${base}/api/sign`)).toBe(true);
    for (const m of ["POST", "PUT", "PATCH", "DELETE"]) expect(may(m, `${base}/a`)).toBe(false);
    expect(may("DELETE", `${base}/api/sign`)).toBe(false);
    expect(may("POST", "https://other.test/api/sign")).toBe(false);
  });
  it("lets only named read-only server actions through, wherever they are posted", () => {
    expect(may("POST", `${base}/orders`, "fetch", "listOrders")).toBe(true);
    expect(may("POST", `${base}/orders`, "fetch", "deleteOrder")).toBe(false);
    expect(may("POST", `${base}/api/sign`, "fetch", "")).toBe(false);
    expect(may("POST", "https://other.test/orders", "fetch", "listOrders")).toBe(false);
    const id = "40".repeat(21);
    expect(actionNames(`let a=(0,r.createServerReference)("${id}",r.callServer,void 0,r.findSourceMapURL,"listOrders");`)).toEqual([[id, "listOrders"]]);
  });
  it("loads images from elsewhere but never opens or queries another site", () => {
    expect(may("GET", "https://files.test/a.png", "image")).toBe(true);
    expect(may("GET", "https://app.example.com/", "document")).toBe(false);
    expect(may("GET", "https://app.example.com/api", "xhr")).toBe(false);
  });
});

describe("capture recipe", () => {
  it("cannot name an unrelated secret or a production environment", () => {
    const ok = { previews: { environment: "Preview", bypassEnv: "X_VERCEL_BYPASS" }, signIn: { path: "/login", email: "a@b.test", testLogins: { path: "/api/t", passwordEnv: "X_LOGINS_PASSWORD" } } };
    expect(captureRecipeSchema.safeParse(ok).success).toBe(true);
    expect(captureRecipeSchema.safeParse({ previews: { environment: "Preview", bypassEnv: "ANTHROPIC_API_KEY" } }).success).toBe(false);
    expect(captureRecipeSchema.safeParse({ previews: { environment: "Production" } }).success).toBe(false);
  });
});

describe("markSameLooking", () => {
  const shot = (phase: "before" | "after", page: string, hash: string) => ({
    page, hash,
    item: { key: `${phase}${page}`, type: "screenshot" as const, origin: "capture" as const, label: page, phase },
  });
  it("labels both pictures when a page did not change, and leaves real differences alone", () => {
    const shots = [shot("before", "a", "1"), shot("after", "a", "1"), shot("before", "b", "1"), shot("after", "b", "2")];
    expect(markSameLooking(shots)).toBe(false);
    expect(shots.map((s) => s.item.label.includes("looks the same"))).toEqual([true, true, false, false]);
  });
  it("is true only when every compared page looks the same", () => {
    expect(markSameLooking([shot("before", "a", "1"), shot("after", "a", "1")])).toBe(true);
    expect(markSameLooking([shot("after", "a", "1")])).toBe(false);
  });
});

describe("reasonNotSeen", () => {
  const looked = "Showroom did not capture this change: the preview opens but the test account cannot sign in.";
  it("keeps the reason an earlier run found by looking", () => {
    expect(reasonNotSeen(looked, undefined)).toBe(looked);
    expect(reasonNotSeen(looked, "the capture password (X) is not set here")).toBe(looked);
  });
  it("replaces a reason that only said nothing could look", () => {
    expect(reasonNotSeen(undefined, undefined)).toContain("no browser");
    expect(reasonNotSeen(reasonNotSeen(undefined, "the project has no capture recipe at all"), undefined)).toContain("no browser");
    expect(reasonNotSeen(reasonNotSeen(undefined, "the preview protection bypass (X) is not set here"), undefined)).toContain("no browser");
  });
});
