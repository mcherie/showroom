import { describe, expect, it } from "vitest";
import { fileKind, sortChange } from "./sort";

const f = (path: string, lines = 10) => ({ path, additions: lines, deletions: 0 });

describe("fileKind", () => {
  it.each([
    ["apps/web/src/components/button.tsx", "screen"],
    ["src/app/settings/page.tsx", "screen"],
    ["src/app/api/orders/route.ts", "backend"],
    ["apps/foundation/src/app/actions/billing.ts", "backend"],
    ["src/lib/valuation.ts", "backend"],
    ["supabase/migrations/20261201_add_note.sql", "database"],
    ["drizzle/0001_change_meta.sql", "database"],
    [".github/workflows/deploy-production.yml", "infrastructure"],
    ["Dockerfile", "infrastructure"],
    ["pnpm-lock.yaml", "dependencies"],
    ["apps/web/package.json", "dependencies"],
    ["src/lib/__tests__/money.test.ts", "tests"],
    ["apps/e2e/tests/login.spec.ts", "tests"],
    ["docs/billing.md", "docs"],
    ["biome.jsonc", "maintenance"],
  ])("%s is %s", (path, kind) => {
    expect(fileKind(path).kind).toBe(kind);
  });
});

describe("sortChange", () => {
  it("lets a dependencies label decide", () => {
    expect(sortChange({ title: "Resolve advisories", labels: ["dependencies"], files: [f("pnpm-lock.yaml")] })).toMatchObject({ kind: "dependencies", reason: 'labelled dependencies ("dependencies")' });
  });

  it("lets a maintenance label win over code it touches", () => {
    const r = sortChange({ title: "Remove dead code", labels: ["maintenance"], files: [f("src/lib/export.ts", 200)] });
    expect(r.kind).toBe("maintenance");
    expect(r.kinds).toEqual(["maintenance", "backend"]);
  });

  it("reads conventional-commit titles", () => {
    expect(sortChange({ title: "test(billing): pin the clock", labels: [], files: [f("src/lib/billing.ts")] }).kind).toBe("maintenance");
    expect(sortChange({ title: "Bump next from 16.3.0 to 16.4.0", labels: [], files: [f("package.json")] }).kind).toBe("dependencies");
  });

  it("calls a change made only of tests maintenance", () => {
    expect(sortChange({ title: "Let the e2e helper settle", labels: [], files: [f("apps/e2e/tests/helpers/landing.ts")] })).toMatchObject({ kind: "maintenance", reason: "only test files" });
  });

  it("calls UI-led work a screen change and keeps the rest as secondary kinds", () => {
    const r = sortChange({
      title: "Crop report photos",
      labels: [],
      files: [f("src/components/crop.tsx", 120), f("src/lib/image.ts", 60), f("supabase/migrations/1_crop.sql", 20)],
    });
    expect(r.kind).toBe("screen");
    expect(r.kinds).toEqual(["screen", "backend", "database"]);
    expect(r.reason).toContain("includes a database change");
  });

  it("calls a change screen when UI is a real share of it, even if server code is larger", () => {
    const r = sortChange({ title: "Coupons", labels: [], files: [f("src/app/actions/coupon.ts", 200), f("src/components/coupon-picker.tsx", 60)] });
    expect(r.kind).toBe("screen");
    expect(r.reason).toMatch(/changes what people see/);
  });

  it("calls server-led work backend", () => {
    expect(sortChange({ title: "Retry batches", labels: [], files: [f("src/lib/sorter.ts", 300), f("src/components/x.tsx", 5)] }).kind).toBe("backend");
  });

  it("calls a migration-only change database", () => {
    expect(sortChange({ title: "Add index", labels: [], files: [f("db/migrations/2_idx.sql")] }).kind).toBe("database");
  });

  it("calls deploy config infrastructure", () => {
    expect(sortChange({ title: "Deploy on tags", labels: [], files: [f(".github/workflows/deploy.yml")] }).kind).toBe("infrastructure");
  });

  it("gives a change with no files a kind", () => {
    expect(sortChange({ title: "Empty", labels: [], files: [] })).toMatchObject({ kind: "maintenance", reason: "no files changed" });
  });
});
