/**
 * Carry this machine's notes and own screenshots to another Showroom, through its team-only import.
 *   pnpm carry --base https://showroom.kilter.cloud [--project <slug>]
 * Reads the local database and storage (load `kilter env` and secrets.env first) and signs in there
 * as the seeded team account (LIVE_TEAM_PASSWORD, else SHOWROOM_TEST_TEAM_PASSWORD). A note a person
 * wrote is never exported and never replaced.
 */
import { chromium } from "playwright";
import { getDb } from "../src/db";
import { projects } from "../src/db/schema";
import { exportBundle } from "../src/lib/carry";
import { getStorage } from "../src/storage";
import { accounts, signInAs } from "./lib/authentik.mjs";

const arg = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const base = arg("base")?.replace(/\/$/, "");
if (!base)
  throw new Error("--base <address of the other Showroom> is required");
accounts.team.password =
  process.env.LIVE_TEAM_PASSWORD ?? accounts.team.password;

const browser = await chromium.launch();
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  await signInAs(page, base, "team", "/projects", ".data");
  const headers = { Origin: new URL(base).origin };
  const storage = await getStorage();
  const only = arg("project");
  // Leave the notes of these changes out, so the other Showroom writes its own: --skip-notes pr:1,pr:2
  const skip = new Set((arg("skip-notes") ?? "").split(","));
  for (const p of await getDb().select().from(projects)) {
    if (only && p.slug !== only) continue;
    const bundle = await exportBundle(getDb(), p.slug);
    if (!bundle) continue;
    for (const c of bundle.changes)
      if (skip.has(c.sourceKey)) c.note = undefined;
    let sent = 0;
    for (const key of new Set(
      bundle.changes.flatMap((c) => c.shots.map((s) => s.storageKey)),
    )) {
      const file = await storage.get(key);
      if (!file) continue;
      const res = await context.request.put(
        `${base}/api/import/${p.slug}/files/${key}`,
        {
          headers: { ...headers, "Content-Type": "image/png" },
          data: file.bytes,
        },
      );
      if (!res.ok())
        throw new Error(
          `${key}: HTTP ${res.status()} ${(await res.text()).slice(0, 200)}`,
        );
      sent++;
    }
    const res = await context.request.post(`${base}/api/import/${p.slug}`, {
      headers,
      data: bundle,
    });
    console.log(
      `${p.slug}: ${sent} images sent; HTTP ${res.status()} ${(await res.text()).slice(0, 1500)}`,
    );
    if (!res.ok()) process.exitCode = 1;
  }
} finally {
  await browser.close();
}
process.exit();
