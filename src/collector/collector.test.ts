// @vitest-environment node
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "@/db";
import { changes, evidence, sources } from "@/db/schema";
import { MemoryStorage, setStorage } from "@/storage";
import { createTestDb } from "@/db/test-db";
import { detectFlags } from "./adapters/flags";
import { issueRefs } from "./adapters/linked-issues";
import { gather, releaseName } from "./index";
import { upsertProject } from "./projects";
import { fakeGitHub } from "./testing/fake-github";

const repo = {
  prs: [
    { number: 7, title: "Add a wish list", body: 'Closes #3, see #8 <img src="https://github.com/o/r/blob/abc/shot.png?raw=true" alt="Wish list after, 390 wide">', mergedAt: "2026-12-02T10:00:00Z", files: ["src/app/page.tsx"], closes: [{ number: 3, title: "Wish list" }] },
    { number: 8, title: "Bump next", labels: ["dependencies"], mergedAt: "2026-12-03T10:00:00Z", files: ["package.json"] },
  ],
  issues: [{ number: 3, title: "Wish list" }],
  runs: [{ name: "Deploy production", path: ".github/workflows/deploy-production.yml", head_sha: "merge7", conclusion: "success" }],
};

describe("gather", () => {
  let db: Db;
  let close: () => Promise<void>;
  let projectId: number;

  const storage = new MemoryStorage();
  beforeAll(async () => {
    setStorage(storage);
    ({ db, close } = await createTestDb());
    const p = await upsertProject(db, { repo: "https://github.com/o/r", releaseRule: { kind: "dates", from: "2026-12-01", to: "2026-12-11" } });
    projectId = p.id;
  }, 30_000);
  afterAll(() => close());

  it("turns merged PRs into changes with files, labels, issues, checks and deploys", async () => {
    const gh = fakeGitHub(repo);
    const report = await gather(db, projectId, { github: { fetch: gh.fetch } });
    expect(report).toMatchObject({ total: 2, added: 2, updated: 0 });
    const rows = await db.select().from(changes).orderBy(changes.position);
    expect(rows.map((r) => r.sourceKey)).toEqual(["pr:7", "pr:8"]);
    expect(rows[0]?.files[0]?.path).toBe("src/app/page.tsx");
    expect(rows[0]?.linkedIssues).toEqual([{ number: 3, title: "Wish list", url: "https://github.com/o/r/issues/3" }]);
    expect(rows[0]?.checks).toEqual([{ name: "ci", conclusion: "success" }]);
    expect(rows[0]?.meta.deploys?.[0]?.via).toBe("Deploy production");
    expect(rows[1]?.labels).toEqual(["dependencies"]);
    expect(rows.map((r) => r.kind)).toEqual(["screen", "dependencies"]);
    const ev = await db.select().from(evidence).where(eq(evidence.changeId, rows[0]!.id));
    expect(ev.find((e) => e.type === "screenshot")).toMatchObject({ phase: "after", origin: "pr-body", width: 320, height: 200 });
    expect(storage.files.size).toBe(1);
    const deps = await db.select().from(evidence).where(eq(evidence.changeId, rows[1]!.id));
    expect(deps.map((e) => e.type)).toEqual(["summary"]);
    const src = await db.select().from(sources);
    expect(src.map((s) => s.adapter)).toContain("deploys");
  });

  it("reads workflow runs when the token may not read checks (fine-grained tokens)", async () => {
    const fresh = await createTestDb();
    const p = await upsertProject(fresh.db, { repo: "o/r", releaseRule: { kind: "dates", from: "2026-12-01", to: "2026-12-11" } });
    const gh = fakeGitHub({ ...repo, refuseChecks: true, runs: [{ name: "CI", path: ".github/workflows/ci.yml", head_sha: "head7", conclusion: "success" }] });
    const report = await gather(fresh.db, p.id, { github: { fetch: gh.fetch } });
    const rows = await fresh.db.select().from(changes).orderBy(changes.position);
    expect(rows.map((r) => r.checks)).toEqual([[{ name: "CI", conclusion: "success" }], []]);
    expect(report.sources.find((s) => s.adapter === "checks")?.gaps[0]?.why).toMatch(/fine-grained/);
    await fresh.close();
  });

  it("is idempotent and keeps what a person corrected", async () => {
    const [first] = await db.select().from(changes).where(eq(changes.sourceKey, "pr:7"));
    await db
      .update(changes)
      .set({ note: "Edited by a person", noteEdited: true, hidden: true, kind: "backend", kindEdited: true })
      .where(eq(changes.id, first!.id));
    const report = await gather(db, projectId, { github: { fetch: fakeGitHub(repo).fetch } });
    expect(report).toMatchObject({ total: 2, added: 0, updated: 2 });
    expect(await db.select().from(changes)).toHaveLength(2);
    const [again] = await db.select().from(changes).where(eq(changes.sourceKey, "pr:7"));
    expect(again).toMatchObject({ id: first!.id, note: "Edited by a person", noteEdited: true, hidden: true, kind: "backend" });
  });

  it("answers from the cache when GitHub rate-limits", async () => {
    const gh = fakeGitHub(repo, { rateLimited: () => true });
    const report = await gather(db, projectId, { github: { fetch: gh.fetch } });
    expect(report.total).toBe(2);
    expect(report.github.rateLimitedFromCache).toBeGreaterThan(0);
  });

  it("uses commits on the default branch when the repo has no PRs", async () => {
    const p = await upsertProject(db, { repo: "o/r2", releaseRule: { kind: "dates", from: "2026-12-01", to: "2026-12-11" } });
    const gh = fakeGitHub({ prs: [], commits: [{ sha: "abc123", message: "Add a footer\n\nFixes #4", date: "2026-12-05T00:00:00Z", files: ["src/footer.tsx"] }] });
    const fetchO = (async (u: string | URL | Request, i?: RequestInit) => gh.fetch(String(u).replace("/o/r2", "/o/r"), i)) as typeof fetch;
    const report = await gather(db, p.id, { github: { fetch: fetchO } });
    expect(report.total).toBe(1);
    const ev = await db.select().from(evidence);
    expect(ev.filter((e) => e.type === "missing").length).toBeGreaterThan(0);
    const [row] = await db.select().from(changes).where(eq(changes.sourceKey, "commit:abc123"));
    expect(row).toMatchObject({ origin: "commit", title: "Add a footer" });
    expect(row?.files[0]?.path).toBe("src/footer.tsx");
  });
});

describe("helpers", () => {
  it("finds issue references in text", () => {
    expect(issueRefs("Closes #12 and (#13), not abc#14; https://github.com/o/r/issues/15", "o", "r").sort()).toEqual([12, 13, 15]);
  });
  it("detects added feature-flag checks only", () => {
    expect(detectFlags('+ if (useFeatureFlagEnabled("new-billing")) {\n- isFeatureEnabled("old")')).toEqual(["new-billing (PostHog)"]);
  });
  it("names a release from its rule", () => {
    expect(releaseName({ kind: "dates", from: "2026-12-01", to: "2026-12-11" })).toBe("Dec 1 – Dec 11, 2026");
    expect(releaseName({ kind: "tags", fromTag: "v1", toTag: "v2" })).toBe("v1 → v2");
  });
});
