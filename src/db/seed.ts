import { and, eq } from "drizzle-orm";
import type { Db } from "./index";
import {
  changes,
  comments,
  evidence,
  members,
  projects,
  releases,
  signoffs,
} from "./schema";

/**
 * Seed data for development and tests. Fictional only: no real customer,
 * repo or person. Idempotent: a second run changes nothing.
 */
export const SEED_PROJECT_SLUG = "example-storefront";

export async function seed(db: Db) {
  const [existing] = await db
    .select()
    .from(projects)
    .where(eq(projects.slug, SEED_PROJECT_SLUG));
  if (existing) return existing;

  const [project] = await db
    .insert(projects)
    .values({
      slug: SEED_PROJECT_SLUG,
      name: "Example Storefront",
      repo: "example-org/storefront",
      releaseRule: { kind: "dates", from: "2026-11-01", to: "2026-11-14" },
      tryItUrl: "https://storefront.example.test",
    })
    .returning();
  if (!project) throw new Error("seed: project insert returned nothing");

  await db.insert(members).values([
    { projectId: project.id, email: "team@showroom.test", role: "team" },
    { projectId: project.id, email: "client@example.test", role: "client" },
  ]);

  const [release] = await db
    .insert(releases)
    .values({
      projectId: project.id,
      name: "Nov 1 – Nov 14",
      rule: project.releaseRule,
      status: "published",
      gatheredAt: new Date("2026-11-15T12:00:00Z"),
      publishedAt: new Date("2026-11-15T15:00:00Z"),
    })
    .returning();
  if (!release) throw new Error("seed: release insert returned nothing");

  const rows = await db
    .insert(changes)
    .values([
      {
        releaseId: release.id,
        sourceKey: "pr:101",
        origin: "pr",
        number: 101,
        title: "Add a wish list to the product page",
        body: "Shoppers can save a product for later.",
        author: "dev-a",
        url: "https://github.com/example-org/storefront/pull/101",
        mergedAt: new Date("2026-11-03T10:00:00Z"),
        labels: ["feature"],
        files: [
          {
            path: "src/app/products/[id]/page.tsx",
            status: "modified",
            additions: 40,
            deletions: 2,
          },
        ],
        kind: "screen",
        kinds: ["screen"],
        kindReason: "Changes a page under src/app",
        note: "Shoppers can now save a product to a wish list from its page and find it again later.",
        noteSource: "template",
        position: 0,
      },
      {
        releaseId: release.id,
        sourceKey: "pr:102",
        origin: "pr",
        number: 102,
        title: "Reject orders with an expired coupon",
        body: "The checkout API now refuses expired coupons.",
        author: "dev-b",
        url: "https://github.com/example-org/storefront/pull/102",
        mergedAt: new Date("2026-11-05T10:00:00Z"),
        files: [
          {
            path: "src/app/api/checkout/route.ts",
            status: "modified",
            additions: 12,
            deletions: 1,
          },
        ],
        kind: "backend",
        kinds: ["backend"],
        kindReason: "Changes an API route",
        note: "Checkout now turns away coupons that have expired, instead of applying them.",
        noteSource: "template",
        position: 1,
      },
      {
        releaseId: release.id,
        sourceKey: "pr:103",
        origin: "pr",
        number: 103,
        title: "Bump next from 16.3 to 16.4",
        author: "dependabot",
        url: "https://github.com/example-org/storefront/pull/103",
        mergedAt: new Date("2026-11-07T10:00:00Z"),
        labels: ["dependencies"],
        files: [
          {
            path: "package.json",
            status: "modified",
            additions: 1,
            deletions: 1,
          },
        ],
        kind: "dependencies",
        kinds: ["dependencies"],
        kindReason: "Labelled dependencies",
        note: "Updated the web framework to its latest release.",
        noteSource: "template",
        position: 2,
      },
    ])
    .returning();

  const [screen, backend] = rows;
  if (!screen || !backend) throw new Error("seed: change insert failed");

  const [shot] = await db
    .insert(evidence)
    .values([
      {
        changeId: screen.id,
        key: "missing:screenshot",
        type: "missing",
        label: "Screenshot",
        text: "No screenshot in the PR and no capture recipe for this project.",
        origin: "derived",
      },
      {
        changeId: backend.id,
        key: "routes",
        type: "routes",
        label: "What changed",
        text: "The checkout endpoint refuses a coupon past its end date.",
        origin: "derived",
      },
    ])
    .returning();

  await db.insert(signoffs).values({
    changeId: backend.id,
    author: "client@example.test",
    authorName: "Example Client",
    decision: "approved",
  });
  await db.insert(comments).values({
    changeId: screen.id,
    evidenceId: shot?.id,
    author: "client@example.test",
    authorName: "Example Client",
    body: "Can the heart icon sit next to the price?",
    pinX: 0.4,
    pinY: 0.3,
  });

  return project;
}

/** Remove the seed project and everything under it. */
export async function unseed(db: Db) {
  await db.delete(projects).where(and(eq(projects.slug, SEED_PROJECT_SLUG)));
}
