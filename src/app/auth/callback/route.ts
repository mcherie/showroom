import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  finishLogin,
  LOGIN_STATE_COOKIE,
  type LoginState,
  oidcConfig,
} from "@/lib/auth/oidc";
import { appOrigin } from "@/lib/auth/origin";
import {
  openValue,
  SESSION_COOKIE,
  sealSession,
  sessionCookieOptions,
} from "@/lib/auth/session";

/** Authentik sends the browser back here with a code. */
export async function GET(req: Request) {
  const origin = appOrigin(req);
  const fail = (msg: string) =>
    NextResponse.redirect(
      new URL(`/signin?error=${encodeURIComponent(msg)}`, origin),
    );
  const config = oidcConfig();
  if (!config) return fail("Sign-in is not configured");
  const jar = await cookies();
  const saved = openValue<LoginState>(jar.get(LOGIN_STATE_COOKIE)?.value);
  jar.delete({ name: LOGIN_STATE_COOKIE, path: "/auth" });
  const params = new URL(req.url).searchParams;
  const code = params.get("code");
  if (!saved || !code || params.get("state") !== saved.state)
    return fail("Sign-in expired or was tampered with; try again");
  try {
    const viewer = await finishLogin(
      config,
      code,
      saved.verifier,
      `${origin}/auth/callback`,
    );
    jar.set(SESSION_COOKIE, sealSession(viewer), sessionCookieOptions);
    return NextResponse.redirect(new URL(saved.next, origin));
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Sign-in failed");
  }
}
