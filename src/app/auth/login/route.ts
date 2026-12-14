import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  authorizeUrl,
  LOGIN_STATE_COOKIE,
  newLoginState,
  oidcConfig,
} from "@/lib/auth/oidc";
import { appOrigin } from "@/lib/auth/origin";
import { sealValue } from "@/lib/auth/session";

/** Start Authentik sign-in. */
export async function GET(req: Request) {
  const config = oidcConfig();
  if (!config)
    return NextResponse.redirect(
      new URL("/signin?error=Sign-in+is+not+configured", appOrigin(req)),
    );
  const state = newLoginState(new URL(req.url).searchParams.get("next") ?? "/");
  (await cookies()).set(LOGIN_STATE_COOKIE, sealValue(state, 600), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/auth",
    maxAge: 600,
  });
  return NextResponse.redirect(
    authorizeUrl(config, state, `${appOrigin(req)}/auth/callback`),
  );
}
