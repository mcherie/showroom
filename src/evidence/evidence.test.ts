// @vitest-environment node
import { describe, expect, it } from "vitest";
import { captureBlocker, isTestAccount, pagesFor } from "./capture";
import { describeBackend, describeBehindTheScenes, describeDatabase, describeDependencies, routePath, tryItPath, words } from "./describe";
import { imageInfo, rejectImage } from "./image";
import { imagesInBody } from "./pr-screenshots";
import { png } from "@/collector/testing/png";

describe("image checks", () => {
  it("reads a PNG's size and accepts it", () => {
    const b = png(200, 120);
    expect(imageInfo(b)).toEqual({ type: "png", width: 200, height: 120 });
    expect(rejectImage(b)).toBeUndefined();
  });
  it("refuses what is not an image, or too small", () => {
    expect(rejectImage(Buffer.from("<html>not found</html>".repeat(100)))).toMatch(/not a PNG/);
    expect(rejectImage(png(20, 20))).toMatch(/too small/);
  });
});

describe("imagesInBody", () => {
  const html = `<table><thead><tr><th>Before</th><th>After</th></tr></thead><tbody><tr>
    <td><img src="https://github.com/o/r/blob/abc/a.png?raw=true" alt="Cells, 390 wide"></td>
    <td><img src="https://github.com/o/r/blob/abc/b.png?raw=true" alt="Cells, 390 wide"></td></tr></tbody></table>
    <img src="https://img.shields.io/badge/x.svg" alt="badge">
    <img src="https://github.com/o/r/blob/abc/c.png?raw=true" alt="Slot picker after, 1280 wide">
    <img src="https://github.com/o/r/blob/abc/c.png?raw=true" alt="duplicate">`;
  it("finds screenshots with before/after from the table or the alt text, skipping badges and repeats", () => {
    expect(imagesInBody(html)).toEqual([
      { src: "https://github.com/o/r/blob/abc/a.png?raw=true", alt: "Cells, 390 wide", phase: "before" },
      { src: "https://github.com/o/r/blob/abc/b.png?raw=true", alt: "Cells, 390 wide", phase: "after" },
      { src: "https://github.com/o/r/blob/abc/c.png?raw=true", alt: "Slot picker after, 1280 wide", phase: "after" },
    ]);
  });
});

describe("capture rules", () => {
  it("allows only seeded test accounts", () => {
    expect(isTestAccount("demo@ironspector.test")).toBe(true);
    expect(isTestAccount("qa@example.com")).toBe(true);
    expect(isTestAccount("someone@gmail.com")).toBe(false);
  });
  it("says why it cannot capture", () => {
    expect(captureBlocker(null)).toMatch(/no capture recipe/);
    expect(captureBlocker({ baseUrl: "http://localhost:3002", pages: [{ path: "/" }], signIn: { path: "/login", email: "a@b.com", passwordEnv: "X" } })).toMatch(/not a seeded test account/);
    expect(captureBlocker({ baseUrl: "http://localhost:3002", pages: [{ path: "/" }] })).toBeUndefined();
  });
  it("shoots the pages whose files the change touched", () => {
    const recipe = { pages: [{ path: "/a", files: ["src/app/a/"] }, { path: "/b", files: ["src/app/b/"] }, { path: "/" }] };
    expect(pagesFor(recipe, ["src/app/b/page.tsx"]).map((p) => p.path)).toEqual(["/b", "/"]);
  });
});

describe("plain-words descriptions", () => {
  it("names words and routes", () => {
    expect(words("useBulkSortRunner.ts")).toBe("use bulk sort runner");
    expect(routePath("apps/web/src/app/(authenticated)/api/webhooks/stripe/route.ts")).toBe("/api/webhooks/stripe");
    expect(tryItPath([{ path: "src/app/(app)/settings/page.tsx", status: "modified", additions: 1, deletions: 0 }])).toBe("/settings");
    expect(tryItPath([{ path: "src/app/items/[id]/page.tsx", status: "modified", additions: 1, deletions: 0 }])).toBeUndefined();
  });

  it("describes backend routes, actions, logic and covering tests", () => {
    const d = describeBackend([
      { path: "src/app/api/orders/route.ts", status: "modified", additions: 4, deletions: 1, patch: "+export async function POST(req) {" },
      { path: "src/app/actions/coupons.ts", status: "modified", additions: 9, deletions: 0, patch: '+"use server";\n+export async function applyCoupon() {}' },
      { path: "src/lib/valuationRegister.ts", status: "modified", additions: 30, deletions: 2 },
      { path: "src/lib/valuation.test.ts", status: "modified", additions: 12, deletions: 0 },
    ]);
    expect(d.text).toBe("Routes: POST /api/orders (changed). Server actions: apply coupon. Logic changed in: valuation register.");
    expect(d.tests).toHaveLength(1);
  });

  it("describes what data changed shape and whether existing data is touched", () => {
    const fresh = describeDatabase([
      { path: "supabase/migrations/1_note.sql", status: "added", additions: 6, deletions: 0, patch: '+create table public.notes (id uuid);\n+alter table public.notes enable row level security;\n+create policy "notes_read" on public.notes for select using (true);\n+insert into public.notes values (gen_random_uuid());' },
    ]);
    expect(fresh.lines).toEqual(["New table notes", "Row-level security on notes", 'Access rule "notes_read" on notes']);
    expect(fresh.touchesExistingData).toBe(false);
    const touched = describeDatabase([
      { path: "db/migrations/2.sql", status: "added", additions: 3, deletions: 0, patch: "+alter table orders add column currency text;\n+update orders set currency = 'USD';" },
    ]);
    expect(touched.lines).toEqual(["New column orders.currency"]);
    expect(touched).toMatchObject({ touchesExistingData: true, touching: ["update orders"] });
  });

  it("describes dependency bumps and behind-the-scenes work in one line", () => {
    expect(describeDependencies([{ path: "package.json", status: "modified", additions: 1, deletions: 1, patch: '-    "next": "16.3.0",\n+    "next": "16.4.6",' }])).toBe("Updated next 16.3.0 → 16.4.6.");
    expect(describeBehindTheScenes([
      { path: "src/lib/a.test.ts", status: "modified", additions: 10, deletions: 2 },
      { path: "src/lib/b.test.ts", status: "added", additions: 5, deletions: 0 },
      { path: "docs/x.md", status: "modified", additions: 1, deletions: 1 },
    ])).toBe("Touched 2 test files, 1 doc (19 lines).");
  });
});
