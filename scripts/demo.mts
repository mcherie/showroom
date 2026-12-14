/**
 * The demo path, driven through Showroom's own screens on any deployment:
 *   team adds a repo → runs the gathering → fixes one note → publishes →
 *   client signs in → approves one change, pins a comment on another →
 *   team sees both on Release status → team adds a second repo and gathers it.
 *
 *   pnpm tsx scripts/demo.mts --base https://showroom.kilter.cloud --out docs/proof/step-13 \
 *     --repo rangle/ironspector --from 2026-12-01 --to 2026-12-11 \
 *     --second rangle/agentic-next-template --second-from 2026-03-01 --second-to 2026-03-31 \
 *     --second-capture https://agentic-next-template.vercel.app --second-pages "/, /about"
 *
 * A step whose result is already there (project exists, release already published, change already
 * approved) is skipped, so the script can be run again. Passwords come from the env (see lib/authentik).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, type Page } from "playwright";
import { accounts, signInAs, type Who } from "./lib/authentik.mjs";

const arg = (name: string, fallback = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? (process.argv[i + 1] ?? fallback) : fallback;
};
const base = arg("base", "http://localhost:31297").replace(/\/$/, "");
const out = arg("out", "docs/proof/demo");
const repo = arg("repo");
const second = arg("second");
if (!repo) throw new Error("--repo owner/name is required");
mkdirSync(out, { recursive: true });

const log: string[] = [];
const say = (line: string) => {
  console.log(line);
  log.push(line);
};
const slugOf = (r: string) => r.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const shot = (page: Page, name: string) =>
  page.screenshot({ path: `${out}/${name}.png`, fullPage: true });

const browser = await chromium.launch();
const session = async (who: Who, next: string) => {
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 900 },
  });
  const page = await ctx.newPage();
  // The deployed build shows a cookie banner; decline non-essential cookies whenever it appears.
  await page.addLocatorHandler(
    page.getByTestId("cookie-banner-root"),
    async () => {
      await page
        .getByTestId("cookie-banner-root")
        .getByRole("button", { name: /reject|decline|necessary/i })
        .first()
        .click();
    },
  );
  await signInAs(page, base, who, next, out);
  return page;
};

async function addProject(
  page: Page,
  r: string,
  opts: { from: string; to: string; capture?: string; pages?: string },
) {
  const slug = slugOf(r);
  await page.goto(`${base}/projects`);
  if (await page.locator(`a[href="/p/${slug}/gather"]`).count()) {
    say(`project ${r} is already there`);
    return slug;
  }
  await page.goto(`${base}/projects?new=1`);
  await page.locator('input[name="repo"]').fill(r);
  await page.locator('input[name="from"]').fill(opts.from);
  await page.locator('input[name="to"]').fill(opts.to);
  await page.locator('[name="clientEmails"]').fill(accounts.client.email);
  if (opts.capture)
    await page.locator('input[name="captureBaseUrl"]').fill(opts.capture);
  if (opts.pages) await page.locator('[name="capturePages"]').fill(opts.pages);
  await page.getByRole("button", { name: "Add project" }).click();
  await page.waitForURL((u) => u.pathname.startsWith(`/p/${slug}`), {
    timeout: 30_000,
  });
  say(`added project ${r}`);
  return slug;
}

async function gather(page: Page, slug: string, name: string) {
  await page.goto(`${base}/p/${slug}/gather`);
  await page.getByRole("button", { name: "Run gathering" }).click();
  const status = page.getByRole("status");
  await status.waitFor({ timeout: 20 * 60_000 });
  const text = (await status.innerText()).trim();
  say(`gathering ${slug}: ${text}`);
  if (!/^Gathered/.test(text)) throw new Error(`gathering failed: ${text}`);
  await page.reload();
  await page.locator("main").first().waitFor();
  await shot(page, name);
}

// Team: add the repo, gather, fix one note, publish.
const team = await session("team", "/projects");
const slug = await addProject(team, repo, { from: arg("from"), to: arg("to") });
await team.goto(`${base}/p/${slug}/correct`);
if (await team.getByText("Nothing gathered yet").count())
  await gather(team, slug, "1-gather");
else say(`${slug} was already gathered`);

await team.goto(`${base}/p/${slug}/correct`);
const note = team.locator("textarea").first();
await note.waitFor();
const title = (await team.locator("article h1").first().innerText()).trim();
if (!(await team.getByText("written by a person").count())) {
  await note.fill(
    `${title}. Checked by the delivery team before this walkthrough was published: this is what changed for people using the app.`,
  );
  await team.getByRole("button", { name: "Save note" }).click();
  await team.getByText("written by a person").waitFor({ timeout: 30_000 });
  say(`fixed the note on "${title}"`);
}
await shot(team, "2-correct-note-fixed");
const publish = team.getByRole("button", { name: "Publish walkthrough" });
if (await publish.count()) {
  await publish.click();
  await team
    .getByRole("button", { name: "Published · take back" })
    .waitFor({ timeout: 30_000 });
  say("published the walkthrough");
}
await shot(team, "3-published");

// Client: lands on the walkthrough, approves step 1, pins a comment on a later screen step.
const client = await session("client", "/");
const releasePath = new URL(client.url()).pathname;
if (!/^\/r\/\d+$/.test(releasePath))
  throw new Error(`client landed on ${releasePath}, not a walkthrough`);
say(`client lands on ${releasePath}`);
await client.goto(`${base}${releasePath}?step=1`);
const approve = client.getByRole("button", { name: "Approve", exact: true });
if (await approve.count()) {
  await approve.click();
  await client
    .getByRole("button", { name: "Approved", exact: true })
    .waitFor({ timeout: 30_000 });
}
say(
  `client approved step 1: ${(await client.locator("main h1").first().innerText()).trim()}`,
);
await shot(client, "4-client-approved");

const COMMENT =
  "Can the heading here use the client's wording? Pinned to the spot I mean.";
await client.goto(`${base}${releasePath}/status`);
let pinned = (await client.locator("main").first().innerText()).includes(
  "Pinned to the spot I mean.",
);
for (let step = 2; step <= 40 && !pinned; step++) {
  await client.goto(`${base}${releasePath}?step=${step}`);
  await client.locator("main").first().waitFor();
  const spot = client
    .locator('button[aria-label$="click a spot to comment on it"]')
    .first();
  if (!(await spot.count())) {
    if (!(await client.getByRole("link", { name: /Next/ }).count())) break;
    continue;
  }
  const box = await spot.boundingBox();
  if (!box) continue;
  await client.mouse.click(box.x + box.width * 0.48, box.y + box.height * 0.22);
  await client.getByText("Comment on the spot you marked").waitFor();
  await client
    .getByRole("textbox", { name: "Comment on the spot you marked" })
    .fill(COMMENT);
  await client.getByRole("button", { name: "Comment", exact: true }).click();
  await client
    .getByText("Pinned to the spot I mean.")
    .waitFor({ timeout: 30_000 });
  pinned = true;
  say(
    `client pinned a comment on step ${step}: ${(await client.locator("main h1").first().innerText()).trim()}`,
  );
  await shot(client, "5-client-pinned-comment");
}
if (!pinned)
  throw new Error("no screen step with a screenshot to pin a comment on");

// Team: Release status shows the approval and the comment.
await team.goto(`${base}/p/${slug}/status`);
await team.locator("main").first().waitFor();
const statusText = await team.locator("main").first().innerText();
const approvedOk =
  /Approved\s*\n?\s*1/.test(statusText) || statusText.includes("approved");
const commentOk = statusText.includes("Pinned to the spot I mean.");
say(
  `release status shows the approval: ${approvedOk}; shows the comment: ${commentOk}`,
);
await shot(team, "6-release-status");
if (!approvedOk || !commentOk)
  throw new Error("Release status is missing the approval or the comment");

// Team: a second repo, gathered with no code change.
if (second) {
  const slug2 = await addProject(team, second, {
    from: arg("second-from"),
    to: arg("second-to"),
    capture: arg("second-capture") || undefined,
    pages: arg("second-pages") || undefined,
  });
  await team.goto(`${base}/p/${slug2}/correct`);
  if (await team.getByText("Nothing gathered yet").count())
    await gather(team, slug2, "7-gather-second-repo");
  else say(`${slug2} was already gathered`);
}

await browser.close();
writeFileSync(
  `${out}/demo.txt`,
  `${new Date().toISOString()} ${base}\n${log.join("\n")}\n`,
);
say("demo path done");
