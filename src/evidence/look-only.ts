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

/** The names of Next.js server actions in a page's script, by the id a request carries. */
export function actionNames(script: string): [id: string, name: string][] {
  return [
    ...script.matchAll(
      /createServerReference\)?\(\s*"([0-9a-f]{40,})"[^;]{0,160}?,\s*"(\w+)"\s*\)/g,
    ),
  ].map((m) => [m[1] ?? "", m[2] ?? ""]);
}

/**
 * May the page send this request while Showroom looks at it? Reads are fine, writes are not, except
 * the POST addresses and server actions the recipe lists as read-only. Another site may serve images, styles, fonts
 * and scripts, but is never opened or asked for data, so a preview cannot lead to production.
 */
export function mayRequest(
  base: string,
  recipe: Pick<CaptureRecipe, "readOnlyPosts" | "readOnlyActions">,
  req: { method: string; url: string; type: string; action?: string },
): boolean {
  const url = new URL(req.url);
  if (["data:", "blob:"].includes(url.protocol)) return true;
  const own = url.origin === new URL(base).origin;
  if (["GET", "HEAD", "OPTIONS"].includes(req.method))
    return (
      own ||
      ["image", "stylesheet", "font", "script", "media"].includes(req.type)
    );
  if (!own || req.method !== "POST") return false;
  return req.action === undefined
    ? Boolean(recipe.readOnlyPosts?.includes(url.pathname))
    : Boolean(recipe.readOnlyActions?.includes(req.action));
}

/** A browser that signs in as a seeded test account and then can only look. */
export class LookOnlyBrowser {
  private readonly sessions = new Map<
    string,
    Promise<State | { why: string }>
  >();

  /** Writes that were stopped, for the gathering's details and for writing a recipe. */
  readonly blocked = new Set<string>();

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
        if (!left) {
          const said =
            /[^.!?\n]*\b(couldn.t|could not|unable|invalid|failed|error)\b[^.!?\n]*/i
              .exec(await page.locator("body").innerText())?.[0]
              ?.trim();
          return {
            why: `the preview opens but the test account cannot sign in${said ? ` (it says "${said.slice(0, 120)}")` : ""}`,
          };
        }
        await page.waitForLoadState("load");
      }
      return await context.storageState();
    } catch (e) {
      return { why: e instanceof Error ? firstLine(e.message) : String(e) };
    } finally {
      await context.close();
    }
  }

  private session(base: string, email?: string) {
    const id = `${base} ${email ?? ""}`;
    const found = this.sessions.get(id) ?? this.signIn(base, email);
    this.sessions.set(id, found);
    return found;
  }

  /** Why a build cannot be looked at (gone, or its server is), or undefined when it can. */
  async unusable(base: string): Promise<string | undefined> {
    const state = await this.session(base, this.recipe.signIn?.email);
    return "why" in state ? state.why : undefined;
  }

  async shoot(
    base: string,
    page: PageSpec,
    width: number,
  ): Promise<{ bytes: Buffer; url: string } | { why: string }> {
    const email = this.recipe.signIn && (page.as ?? this.recipe.signIn.email);
    const state = await this.session(base, email);
    if ("why" in state) return state;
    const context = await this.browser.newContext({
      storageState: state,
      viewport: { width, height: HEIGHTS[width] ?? 800 },
      deviceScaleFactor: 2,
      ...(width < 600 ? { isMobile: true, hasTouch: true } : {}),
      serviceWorkers: "block",
    });
    try {
      const scans: Promise<unknown>[] = [];
      const names = new Map<string, string>();
      context.on("response", (res) => {
        if (res.request().resourceType() !== "script") return;
        scans.push(
          res
            .text()
            .then((t) => {
              for (const [id, name] of actionNames(t)) names.set(id, name);
            })
            .catch(() => undefined),
        );
      });
      await context.route("**/*", async (route) => {
        const req = route.request();
        const id = req.headers()["next-action"];
        if (id && !names.has(id)) await Promise.all(scans);
        // An action whose name is not known stays blocked: "" matches nothing.
        const action = id === undefined ? undefined : (names.get(id) ?? "");
        const ok = mayRequest(base, this.recipe, {
          method: req.method(),
          url: req.url(),
          type: req.resourceType(),
          action,
        });
        if (!ok && req.method() !== "GET")
          this.blocked.add(
            `${req.method()} ${id === undefined ? new URL(req.url()).pathname : `action ${action || id}`}`,
          );
        return ok ? route.continue() : route.abort();
      });
      const tab = await context.newPage();
      const url = new URL(page.path, base).href;
      const open = async (href: string) => {
        const res = await tab.goto(href, {
          waitUntil: "load",
          timeout: 45_000,
        });
        await tab.evaluate(DECLINE_CONSENT);
        await tab
          .waitForLoadState("networkidle", { timeout: 12_000 })
          .catch(() => undefined);
        await tab.waitForTimeout(2500);
        return res;
      };
      if (page.via) await open(new URL(page.via, base).href);
      const res = await open(url);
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
      const empty = this.recipe.emptyTexts?.find((t) => text.includes(t));
      if (empty)
        return { why: `the test data does not show there ("${empty}")` };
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
