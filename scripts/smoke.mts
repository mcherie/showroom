/**
 * Smoke test: sign in through Authentik as the seeded test accounts and check what each may open.
 *   pnpm tsx scripts/smoke.mts --base http://localhost:31297 [--out docs/proof/smoke]
 * Passwords come from SHOWROOM_TEST_CLIENT_PASSWORD / SHOWROOM_TEST_TEAM_PASSWORD (secrets.env);
 * they are typed into Authentik's own form and never printed.
 */
import { mkdirSync } from "node:fs";
import { chromium, type Page } from "playwright";

const arg = (name: string, fallback?: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const base = (arg("base", "http://localhost:31297") ?? "").replace(/\/$/, "");
const out = arg("out", "docs/proof/smoke") ?? "docs/proof/smoke";
mkdirSync(out, { recursive: true });

const accounts = {
  client: {
    email: "client@example.test",
    password: process.env.SHOWROOM_TEST_CLIENT_PASSWORD,
  },
  team: {
    email: "team@showroom.test",
    password: process.env.SHOWROOM_TEST_TEAM_PASSWORD,
  },
};

let failures = 0;
function check(ok: boolean, what: string) {
  console.log(`${ok ? "PASS" : "FAIL"} ${what}`);
  if (!ok) failures++;
}

async function signIn(page: Page, who: keyof typeof accounts, next: string) {
  const { email, password } = accounts[who];
  if (!password)
    throw new Error(`No test password for ${who} in the environment`);
  await page.goto(`${base}/signin?next=${encodeURIComponent(next)}`);
  await page.getByRole("link", { name: "Sign in with Authentik" }).click();
  await page.locator('input[name="uidField"]:visible').fill(email);
  await page.locator('button[type="submit"]').first().click();
  const pw = page.getByPlaceholder("Please enter your password");
  await pw.waitFor({ state: "visible" });
  await pw.fill(password);
  await page.locator('button[type="submit"]').first().click();
  try {
    // Authentik may run on the app's own domain (proxied), so wait until we leave its pages.
    const inIdp = (u: URL) =>
      ["/if/", "/flows/", "/application/", "/auth/"].some((p) =>
        u.pathname.startsWith(p),
      );
    await page.waitForURL((u) => u.toString().startsWith(base) && !inIdp(u), {
      timeout: 30_000,
    });
  } catch (e) {
    await page.screenshot({ path: `${out}/signin-stuck-${who}.png` });
    console.log(
      `Stuck at ${new URL(page.url()).pathname}: ${(await page.locator("body").innerText()).slice(0, 300)}`,
    );
    throw e;
  }
  await page.waitForLoadState("load");
  // "/" redirects by role once it streams; wait for the page it settles on.
  await page
    .waitForURL((u) => u.pathname !== "/" && !u.pathname.startsWith("/auth"), {
      timeout: 15_000,
    })
    .catch(() => undefined);
  await page.locator("main").first().waitFor({ timeout: 15_000 });
}

const text = async (page: Page, path: string) => {
  await page.goto(`${base}${path}`);
  await page.locator("main").first().waitFor({ timeout: 15_000 });
  return (await page.locator("body").innerText()).slice(0, 4000);
};

const browser = await chromium.launch();
try {
  const client = await (
    await browser.newContext({ viewport: { width: 1280, height: 900 } })
  ).newPage();
  await signIn(client, "client", "/");
  const landed = new URL(client.url()).pathname;
  check(
    /^\/r\/\d+$/.test(landed),
    `client lands on a walkthrough (${landed}${new URL(client.url()).search})`,
  );
  const body = await client.locator("body").innerText();
  check(/Change 1 of \d+/.test(body), "walkthrough shows its first step");
  await client.screenshot({ path: `${out}/client-walkthrough.png` });
  const img = await client.locator("main img").first().getAttribute("src");
  if (img) {
    const res = await client.request.get(`${base}${img}`);
    const storage = res.headers()["x-showroom-storage"] ?? "unknown";
    check(
      res.ok() && (res.headers()["content-type"] ?? "").startsWith("image/"),
      `screenshot loads (${res.status()}, from ${storage})`,
    );
    if (process.env.SMOKE_EXPECT_STORAGE)
      check(
        storage === process.env.SMOKE_EXPECT_STORAGE,
        `images come from ${process.env.SMOKE_EXPECT_STORAGE}`,
      );
  } else {
    check(false, "first step has a screenshot");
  }
  const releaseId = Number(landed.split("/")[2]);
  check(
    !(await text(client, "/projects")).includes("Add a project"),
    "client cannot open Projects",
  );
  for (const other of [releaseId + 1, releaseId + 2]) {
    check(
      (await text(client, `/r/${other}`)).includes("Not found"),
      `client cannot open release ${other}`,
    );
  }

  const team = await (
    await browser.newContext({ viewport: { width: 1280, height: 900 } })
  ).newPage();
  await signIn(team, "team", "/projects");
  check(
    (await team.locator("body").innerText()).includes("Projects"),
    "team account opens Projects",
  );
  await team.screenshot({ path: `${out}/team-projects.png` });
} finally {
  await browser.close();
}
console.log(failures ? `${failures} check(s) failed` : "smoke test passed");
process.exit(failures ? 1 : 0);
