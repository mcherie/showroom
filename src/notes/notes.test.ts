// @vitest-environment node
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { gather } from "@/collector";
import { upsertProject } from "@/collector/projects";
import { fakeGitHub } from "@/collector/testing/fake-github";
import type { Db } from "@/db";
import { changes } from "@/db/schema";
import { createTestDb } from "@/db/test-db";
import { MemoryStorage, setStorage } from "@/storage";
import { notesAdapter } from "./adapter";
import { parseNotes, type NoteProvider } from "./providers";
import { plainTitle, templateNote } from "./template";
import { noteProblem } from "./validate";

describe("noteProblem", () => {
  it("accepts plain sentences, product names included", () => {
    expect(noteProblem("On an iPhone you can now crop a photo. The original is kept.")).toBeUndefined();
  });
  it.each([
    ["Updated `useBulkSort` so it retries.", "backticks"],
    ["Changed apps/foundation/src/lib/export so it is faster.", "a file path"],
    ["The valuationRegister now retries when it fails.", "a camelCase name"],
    ["Fixed the PR that broke billing for dealers.", "developer jargon"],
    ["One. Two is here. Three is here. Four is here too.", "4 sentences"],
  ])("refuses %s", (note, why) => {
    expect(noteProblem(note)).toContain(why);
  });
});

describe("template notes", () => {
  it("cleans a PR title", () => {
    expect(plainTitle("feat(inspections): add an owner note (#1387, stacked on #1497)")).toBe("add an owner note");
  });
  it("writes a readable note with no code words", () => {
    const n = templateNote({
      title: "fix(billing): Let dealers pay in CAD (#12)",
      body: "## What\n_Posted by a bot._\nDealers in Canada can now pay their invoices in Canadian dollars at the same numbers.\n```ts\nconst x = 1;\n```",
      kind: "screen",
      linkedIssues: [],
    });
    expect(n).toBe("Let dealers pay in CAD. Dealers in Canada can now pay their invoices in Canadian dollars at the same numbers.");
    expect(noteProblem(n)).toBeUndefined();
  });
  it("calls maintenance behind-the-scenes work", () => {
    const n = templateNote({ title: "Add tests to apps/foundation/src/lib/email", body: "", kind: "maintenance", linkedIssues: [] });
    expect(n).toMatch(/^Behind-the-scenes work/);
    expect(noteProblem(n)).toBeUndefined();
  });
});

describe("parseNotes", () => {
  it("reads a JSON array out of a chatty answer", () => {
    expect(parseNotes('Here you go:\n[{"key":"pr:1","note":"A note."}]\nDone.').get("pr:1")).toBe("A note.");
    expect(parseNotes("no json").size).toBe(0);
  });
});

describe("notes in gathering", () => {
  let db: Db;
  let close: () => Promise<void>;
  let projectId: number;
  const repo = {
    prs: [
      { number: 1, title: "Add a wish list", mergedAt: "2026-12-02T10:00:00Z", files: ["src/app/wish/page.tsx"] },
      { number: 2, title: "Add tests to src/lib/cart", labels: ["maintenance"], mergedAt: "2026-12-03T10:00:00Z", files: ["src/lib/cart.test.ts"] },
    ],
  };
  const calls: string[][] = [];
  const fakeModel: NoteProvider = {
    name: "claude-cli",
    available: async () => true,
    async write(batch) {
      calls.push(batch.map((b) => `${b.key}${b.problem ? "!" : ""}`));
      return new Map(
        batch.map((b) => [
          b.key,
          b.key === "pr:1" && !b.problem ? "The wishList is new." : b.key === "pr:2" ? "Uses `vitest` for cart." : "Shoppers can save a product for later. It stays on their wish list until they buy it.",
        ]),
      );
    },
  };

  beforeAll(async () => {
    setStorage(new MemoryStorage());
    ({ db, close } = await createTestDb());
    projectId = (await upsertProject(db, { repo: "o/r", releaseRule: { kind: "dates", from: "2026-12-01", to: "2026-12-11" } })).id;
  }, 30_000);
  afterAll(() => close());

  const adapters = async () => {
    const { ADAPTERS } = await import("@/collector");
    return [...ADAPTERS.filter((a) => a.name !== "notes"), notesAdapter([fakeModel])];
  };

  it("retries a refused note with the reason, then falls back to the template", async () => {
    await gather(db, projectId, { github: { fetch: fakeGitHub(repo).fetch }, adapters: await adapters() });
    expect(calls).toEqual([["pr:1", "pr:2"], ["pr:1!", "pr:2!"]]);
    const rows = await db.select().from(changes).orderBy(changes.position);
    expect(rows[0]).toMatchObject({ noteSource: "claude-cli", note: "Shoppers can save a product for later. It stays on their wish list until they buy it." });
    expect(rows[1]?.noteSource).toBe("template");
    for (const r of rows) expect(noteProblem(r.note ?? "")).toBeUndefined();
  });

  it("never replaces a note a person wrote, nor downgrades a model note", async () => {
    const [first] = await db.select().from(changes).where(eq(changes.sourceKey, "pr:1"));
    await db.update(changes).set({ note: "Written by the team.", noteSource: "person", noteEdited: true }).where(eq(changes.id, first!.id));
    // No model available this time: only the template could write.
    await gather(db, projectId, { github: { fetch: fakeGitHub(repo).fetch } });
    const [again] = await db.select().from(changes).where(eq(changes.sourceKey, "pr:1"));
    expect(again).toMatchObject({ note: "Written by the team.", noteSource: "person" });
  });
});
