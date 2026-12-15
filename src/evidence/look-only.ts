import type { Browser, BrowserContext } from "playwright";
import type { CaptureRecipe } from "@/db/schema";

type PageSpec = NonNullable<CaptureRecipe["pages"]>[number];
type State = Awaited<ReturnType<BrowserContext["storageState"]>>;
const HEIGHTS: Record<number, number> = { 1280: 800, 390: 844 };

/** Clicks a consent banner's decline button, the privacy-preserving choice. */
const DECLINE_CONSENT = `(() => {
  const b = [...document.querySelectorAll("button, [role=button]")].find((el) => /^(reject all|decline( all)?|only (necessary|essential)|necessary only)$/i.test((el.textContent || "").trim()));
  if (b) { b.click(); return true; }
  return false;
})()`;

/**
 * May the page send this request while Showroom looks at it? Reads are fine, writes are not, except
 * the POST addresses the recipe lists as read-only. Another site may serve images, styles, fonts
 * and scripts, but is never opened or asked for data, so a preview cannot lead to production.
 */
export function mayRequest(
  base: string,
  readOnlyPosts: string[],
  req: { method: string; url: string; type: string },
): boolean {
  const url = new URL(req.url);
  if (["data:", "blob:"].includes(url.protocol)) return true;
  const own = url.origin === new URL(base).origin;
  if (["GET", "HEAD", "OPTIONS"].includes(req.method))
    return (
      own ||
      ["image", "stylesheet", "font", "script", "media"].includes(req.type)
    );
  return own && req.method === "POST" && readOnlyPosts.includes(url.pathname);
}

/** A browser that signs in as a seeded test account and then can only look. */
export class LookOnlyBrowser {
  private readonly sessions = new Map<
    string,
    Promise<State | { why: string }>
  >();

  private constructor(
    private readonly browser: Browser,
    private readonly recipe: CaptureRecipe,
  ) {}

  /** undefined where no browser is installed (the deployed app). */
  static async launch(recipe: CaptureRecipe) {
    try {
      const name = "playwright";
      const pw = (await import(
        /* webpackIgnore: true */ /* turbopackIgnore: true */ name
      )) as typeof import("playwright");
      return new LookOnlyBrowser(
        await pw.chromium.launch({ headless: true }),
        recipe,
      );
    } catch {
      return undefined;
    }
  }

  close() {
    return this.browser.close();
  }

  private async signIn(base: string, email?: string) {
    const { signIn, previews } = this.recipe;
    const context = await this.browser.newContext();
    try {
      const bypass = previews?.bypassEnv && process.env[previews.bypassEnv];
      if (bypass) {
        // Trades the secret for a cookie on this one preview; pages never see the secret itself.
        const res = await context.request.get(base, {
          headers: {
            "x-vercel-protection-bypass": bypass,
            "x-vercel-set-bypass-cookie": "true",
          },
        });
        if (res.status() === 404 || res.status() === 410)
          return { why: `its Vercel preview is gone (HTTP ${res.status()})` };
        if (res.status() === 401 || res.status() === 403)
          return { why: "Vercel refused the preview's protection bypass" };
      }
      if (signIn && email) {
        let password = signIn.passwordEnv && process.env[signIn.passwordEnv];
        if (signIn.testLogins) {
          const res = await context.request.post(
            new URL(signIn.testLogins.path, base).href,
            { data: { password: process.env[signIn.testLogins.passwordEnv] } },
          );
          if (!res.ok())
            return {
              why: `its test logins did not open (HTTP ${res.status()})`,
            };
          password = ((await res.json()) as { password?: string }).password;
        }
        const page = await context.newPage();
        const loginUrl = new URL(signIn.path, base);
        await page.goto(loginUrl.href, { waitUntil: "networkidle" });
        await page.fill(signIn.emailField ?? 'input[type="email"]', email);
        await page.fill(
          signIn.passwordField ?? 'input[type="password"]',
          password ?? "",
        );
        await page.click(signIn.submit ?? 'button[type="submit"]');
        const left = await page
          .waitForURL((u) => u.pathname !== loginUrl.pathname, {
            timeout: 30_000,
          })
          .then(() => true)
          .catch(() => false);
        if (!left) return { why: "the test account could not sign in" };
        await page.waitForLoadState("load");
      }
      return await context.storageState();
    } catch (e) {
      return { why: e instanceof Error ? firstLine(e.message) : String(e) };
    } finally {
      await context.close();
    }
  }

  async shoot(
    base: string,
    page: PageSpec,
    width: number,
  ): Promise<{ bytes: Buffer; url: string } | { why: string }> {
    const email = this.recipe.signIn && (page.as ?? this.recipe.signIn.email);
    const id = `${base} ${email ?? ""}`;
    const session = this.sessions.get(id) ?? this.signIn(base, email);
    this.sessions.set(id, session);
    const state = await session;
    if ("why" in state) return state;
    const context = await this.browser.newContext({
      storageState: state,
      viewport: { width, height: HEIGHTS[width] ?? 800 },
      deviceScaleFactor: 2,
      ...(width < 600 ? { isMobile: true, hasTouch: true } : {}),
      serviceWorkers: "block",
    });
    try {
      await context.route("**/*", (route) => {
        const req = route.request();
        return mayRequest(base, this.recipe.readOnlyPosts ?? [], {
          method: req.method(),
          url: req.url(),
          type: req.resourceType(),
        })
          ? route.continue()
          : route.abort();
      });
      const tab = await context.newPage();
      const url = new URL(page.path, base).href;
      const res = await tab.goto(url, { waitUntil: "load", timeout: 45_000 });
      await tab.evaluate(DECLINE_CONSENT);
      await tab
        .waitForLoadState("networkidle", { timeout: 12_000 })
        .catch(() => undefined);
      await tab.waitForTimeout(2500);
      const status = res?.status() ?? 0;
      const text = (await tab.locator("body").innerText()).trim();
      if (
        status >= 400 ||
        text.length < 20 ||
        /application error|not found|internal server error/i.test(
          await tab.title(),
        )
      )
        return { why: `the page was not shown (HTTP ${status})` };
      const landed = new URL(tab.url()).pathname;
      if (landed !== new URL(url).pathname)
        return { why: "the page sent the test account elsewhere" };
      if (page.scrollTo) {
        const target = tab.getByText(page.scrollTo).first();
        if (await target.count()) {
          await target.evaluate((el) => el.scrollIntoView({ block: "center" }));
          await tab.waitForTimeout(1500);
        }
      }
      return {
        bytes: await tab.screenshot({ fullPage: false, type: "png" }),
        url,
      };
    } catch (e) {
      return { why: e instanceof Error ? firstLine(e.message) : String(e) };
    } finally {
      await context.close();
    }
  }
}

const firstLine = (s: string) => s.split("\n")[0] ?? s;
