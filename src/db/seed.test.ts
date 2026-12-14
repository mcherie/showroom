// @vitest-environment node
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "./index";
import {
  changes,
  comments,
  members,
  projects,
  releases,
  signoffs,
} from "./schema";
import { SEED_PROJECT_SLUG, seed, unseed } from "./seed";
import { createTestDb } from "./test-db";

describe("schema with seed data", () => {
  let db: Db;
  let close: () => Promise<void>;

  beforeAll(async () => {
    ({ db, close } = await createTestDb());
    await seed(db);
  }, 30_000);
  afterAll(() => close());

  it("holds a project with a published release of changes", async () => {
    const [project] = await db
      .select()
      .from(projects)
      .where(eq(projects.slug, SEED_PROJECT_SLUG));
    expect(project?.releaseRule).toEqual({
      kind: "dates",
      from: "2026-11-01",
      to: "2026-11-14",
    });
    const rels = await db.select().from(releases);
    expect(rels).toHaveLength(1);
    expect(rels[0]?.status).toBe("published");
    const rows = await db.select().from(changes);
    expect(rows.map((c) => c.kind).sort()).toEqual([
      "backend",
      "dependencies",
      "screen",
    ]);
  });

  it("records a sign-off and a pinned comment", async () => {
    const [s] = await db.select().from(signoffs);
    expect(s?.decision).toBe("approved");
    const [c] = await db.select().from(comments);
    expect(c?.pinX).toBeCloseTo(0.4);
  });

  it("is idempotent", async () => {
    await seed(db);
    expect(await db.select().from(projects)).toHaveLength(1);
    expect(await db.select().from(members)).toHaveLength(2);
  });

  it("refuses a duplicate change in one release", async () => {
    const [rel] = await db.select().from(releases);
    await expect(
      db.insert(changes).values({
        releaseId: rel!.id,
        sourceKey: "pr:101",
        origin: "pr",
        title: "dup",
        url: "x",
      }),
    ).rejects.toThrow();
  });

  it("removes everything under a project", async () => {
    await unseed(db);
    expect(await db.select().from(changes)).toHaveLength(0);
    expect(await db.select().from(comments)).toHaveLength(0);
  });
});
