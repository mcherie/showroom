/**
 * Prove the client invite end to end: the team invites a made-up client on the Projects screen, the
 * one-time link sets a password, and the client sees only that project's published walkthroughs.
 *   pnpm invite:check --base <url> --project <slug with a published release> [--out <dir>]
 * The made-up client (@client.test) loses access again at the end. Nothing secret is printed.
 */
import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import { chromium, type Page } from "playwright";
import { signInAs } from "./lib/authentik.mjs";

const arg = (name: string, fallback = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? (process.argv[i + 1] ?? fallback) : fallback;
};
const base = arg("base", "http://localhost:31297").replace(/\/$/, "");
const slug = arg("project");
const out = arg("out", "docs/proof/note-1-invite");
if (!slug) throw new Error("--project <slug> is required");
mkdirSync(out, { recursive: true });
const email = `invited-${randomBytes(3).toString("hex")}@client.test`;
let failures = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "PASS" : "FAIL"} ${what}`);
  if (!ok) failures++;
};

/** A page's text once it has settled: a walkthrough step, or a "not found". */
const settled = async (page: Page, path: string) => {
  await page.goto(`${base}${path}`);
  const body = page.locator("body");
  await body
    .getByText(/Change 1 of \d+|could not be found|not found|404/i)
    .first()
    .waitFor({ timeout: 30_000 });
  return body.innerText();
};

const browser = await chromium.launch();
const size = { viewport: { width: 1280, height: 900 } };
try {
  const team = await (await browser.newContext(size)).newPage();
  await signInAs(team, base, "team", "/projects", out);
  await team.goto(`${base}/projects`);
  const row = team
    .locator("details")
    .filter({ hasText: "Clients (" })
    .and(team.locator(`[data-project="${slug}"]`));
  await row.locator("summary").click();
  await row.getByLabel("Client's email").fill(email);
  await row.getByRole("button", { name: "Invite client" }).click();
  const field = row.getByLabel("One-time link");
  await field.waitFor({ timeout: 30_000 });
  const link = await field.inputValue();
  check(
    link.startsWith(`${base}/if/flow/`),
    "the team gets a link on Showroom's own address",
  );
  // The link is a live credential until used: hide it in the saved picture.
  await field.evaluate((el) => {
    (el as HTMLInputElement).style.filter = "blur(5px)";
  });
  await team.screenshot({ path: `${out}/team-invites.png`, fullPage: true });

  const ctx = await browser.newContext(size);
  const client = await ctx.newPage();
  await client.goto(link);
  const password = randomBytes(18).toString("base64url");
  const boxes = client.locator('input[type="password"]:visible');
  await boxes.nth(1).waitFor({ timeout: 30_000 });
  await client.screenshot({ path: `${out}/client-sets-password.png` });
  await boxes.nth(0).fill(password);
  await boxes.nth(1).fill(password);
  await client.locator('button[type="submit"]').first().click();
  await client
    .waitForURL((u) => u.pathname.startsWith("/r/"), { timeout: 45_000 })
    .catch(() => undefined);
  const landed = new URL(client.url()).pathname;
  check(
    /^\/r\/\d+$/.test(landed),
    `the client sets a password and lands on the walkthrough (${landed})`,
  );
  await client.screenshot({ path: `${out}/client-lands.png` });
  for (const path of ["/projects", `/projects/${slug}/edit`]) {
    await client.goto(`${base}${path}`);
    check(
      !(await client.locator("body").innerText()).includes("Invite client"),
      `the client cannot open ${path}`,
    );
  }
  const ids = Array.from({ length: 8 }, (_, i) => i + 1);
  const open: string[] = [];
  for (const id of ids) {
    if (/Change 1 of \d+/.test(await settled(client, `/r/${id}`)))
      open.push(`/r/${id}`);
  }
  check(
    open.join() === landed,
    `of releases 1 to 8 the client can open only ${open.join(", ") || "none"}`,
  );

  const again = await (await browser.newContext(size)).newPage();
  await again.goto(link);
  await again
    .getByText("already used or has expired")
    .first()
    .waitFor({ timeout: 30_000 })
    .catch(() => undefined);
  await again.screenshot({ path: `${out}/link-used-twice.png` });
  check(
    (await again.getByText("already used or has expired").count()) > 0 &&
      (await again.locator('input[type="password"]:visible').count()) === 0,
    "the link does not work a second time",
  );

  await team.goto(`${base}/projects`);
  await row.locator("summary").click();
  await row
    .locator("li", { hasText: email })
    .getByRole("button", { name: "Remove" })
    .click();
  await row
    .locator("li", { hasText: email })
    .waitFor({ state: "detached", timeout: 15_000 });
  check(
    !/Change 1 of \d+/.test(await settled(client, landed)),
    "after Remove, the client can no longer open it",
  );
} finally {
  await browser.close();
}
process.exit(failures ? 1 : 0);
