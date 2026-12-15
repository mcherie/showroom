// @vitest-environment node
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { png } from "@/collector/testing/png";
import type { Db } from "@/db";
import { changes, evidence, projects, releases } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { MemoryStorage } from "@/storage";
import { type Bundle, exportBundle, importBundle, isCaptureKey } from "./carry";

const rule = { kind: "dates", from: "2026-12-01", to: "2026-12-11" } as const;
const CLI = "You can now sort photos faster. The board holds still while you do it.";

async function site(notes: { key: string; note: string; source: "person" | "claude-cli" | "template" | "model" }[]) {
  const t = await createTestDb();
  const [p] = await t.db.insert(projects).values({ slug: "o-r", name: "r", repo: "o/r", releaseRule: rule }).returning();
  const [r] = await t.db.insert(releases).values({ projectId: p!.id, name: "Dec", rule }).returning();
  for (const n of notes)
    await t.db.insert(changes).values({
      releaseId: r!.id, sourceKey: n.key, origin: "pr", title: n.key, url: "https://x.test",
      note: n.note, noteSource: n.source, noteEdited: n.source === "person",
    });
  return t;
}
const noteOf = async (db: Db, key: string) => (await db.select().from(changes).where(eq(changes.sourceKey, key)))[0];

describe("carrying notes and screenshots to another Showroom", () => {
  let local: Awaited<ReturnType<typeof site>>;
  let live: Awaited<ReturnType<typeof site>>;
  let bundle: Bundle;
  const storage = new MemoryStorage();
  const key = "projects/o-r/pr-1/capture-after-home-1280.png";
  beforeAll(async () => {
    local = await site([
      { key: "pr:1", note: CLI, source: "claude-cli" },
      { key: "pr:2", note: CLI, source: "claude-cli" },
      { key: "pr:3", note: CLI, source: "claude-cli" },
      { key: "pr:4", note: "A person wrote this one on the build machine.", source: "person" },
    ]);
    const one = await noteOf(local.db, "pr:1");
    await local.db.insert(evidence).values({ changeId: one!.id, key: "capture:after:home:1280", type: "screenshot", label: "Home", storageKey: key, origin: "capture", phase: "after" });
    live = await site([
      { key: "pr:1", note: "Template text for the first change.", source: "template" },
      { key: "pr:2", note: "A person wrote this note on the live site.", source: "person" },
      { key: "pr:3", note: "The model wrote this better note already.", source: "model" },
      { key: "pr:4", note: "Template text for the fourth change.", source: "template" },
    ]);
    const l1 = await noteOf(live.db, "pr:1");
    await live.db.insert(evidence).values({ changeId: l1!.id, key: "derived:missing:screenshot", type: "missing", label: "Screenshot", text: "none" });
    bundle = (await exportBundle(local.db, "o-r"))!;
  });
  afterAll(async () => { await local.close(); await live.close(); });

  it("leaves people's notes out of the export", () => {
    expect(bundle.changes.find((c) => c.sourceKey === "pr:4")?.note).toBeUndefined();
  });

  it("replaces templates, never a person's note or a better one", async () => {
    const r = await importBundle(live.db, storage, bundle);
    expect(r).toMatchObject({ notes: 1, keptPerson: 1, keptSameOrBetter: 1, shots: 0, filesMissing: [key] });
    expect((await noteOf(live.db, "pr:1"))?.note).toBe(CLI);
    expect((await noteOf(live.db, "pr:2"))?.note).toMatch(/on the live site/);
    expect((await noteOf(live.db, "pr:3"))?.noteSource).toBe("model");
  });

  it("adds a screenshot once its file is here, clears 'missing', and can run again", async () => {
    await storage.put(key, png(200, 120), "image/png");
    for (let i = 0; i < 2; i++) expect((await importBundle(live.db, storage, bundle)).shots).toBe(1);
    const l1 = await noteOf(live.db, "pr:1");
    const ev = await live.db.select().from(evidence).where(eq(evidence.changeId, l1!.id));
    expect(ev.map((e) => e.key)).toEqual(["capture:after:home:1280"]);
  });

  it("takes only this project's own captures", () => {
    expect(isCaptureKey("o-r", key)).toBe(true);
    expect(isCaptureKey("o-r", "projects/other/pr-1/capture-after.png")).toBe(false);
    expect(isCaptureKey("o-r", "projects/o-r/../x/capture-after.png")).toBe(false);
    expect(isCaptureKey("o-r", "projects/o-r/pr-1/pr-abc.png")).toBe(false);
  });
});
