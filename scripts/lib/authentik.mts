/**
 * Sign in to Showroom through Authentik as one of the seeded test accounts.
 * Passwords come from SHOWROOM_TEST_CLIENT_PASSWORD / SHOWROOM_TEST_TEAM_PASSWORD; they are typed
 * into Authentik's own form and never printed.
 */
import type { Page } from "playwright";

export const accounts = {
  client: {
    email: "client@example.test",
    password: process.env.SHOWROOM_TEST_CLIENT_PASSWORD,
  },
  team: {
    email: "team@showroom.test",
    password: process.env.SHOWROOM_TEST_TEAM_PASSWORD,
  },
};
export type Who = keyof typeof accounts;

export async function signInAs(
  page: Page,
  base: string,
  who: Who,
  next: string,
  out: string,
) {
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
