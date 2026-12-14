import { createHash, randomBytes } from "node:crypto";
import type { Viewer } from "./session";

/**
 * Authentik OIDC (authorization code + PKCE, confidential client).
 * AUTHENTIK_URL is the address the server reaches (in-cluster); AUTHENTIK_PUBLIC_URL the one
 * a browser reaches (defaults to APP_URL, where the app proxies Authentik, else AUTHENTIK_URL). The app slug defaults to "showroom".
 */
export type OidcConfig = {
  internalUrl: string;
  publicUrl: string;
  slug: string;
  clientId: string;
  clientSecret: string;
  teamGroup: string;
};

export function oidcConfig(env: Env = process.env): OidcConfig | undefined {
  const internalUrl = env.AUTHENTIK_URL?.replace(/\/$/, "");
  const clientId = env.AUTHENTIK_CLIENT_ID;
  const clientSecret = env.AUTHENTIK_CLIENT_SECRET;
  if (!internalUrl || !clientId || !clientSecret) return undefined;
  return {
    internalUrl,
    publicUrl: (env.AUTHENTIK_PUBLIC_URL ?? env.APP_URL ?? internalUrl).replace(
      /\/$/,
      "",
    ),
    slug: env.AUTHENTIK_APP_SLUG ?? "showroom",
    clientId,
    clientSecret,
    teamGroup: env.AUTHENTIK_TEAM_GROUP ?? "showroom-team",
  };
}

export const LOGIN_STATE_COOKIE = "showroom_oidc";

export function authentikConfigured(): boolean {
  return Boolean(oidcConfig());
}

export type LoginState = {
  state: string;
  verifier: string;
  nonce: string;
  next: string;
};

export function newLoginState(next: string): LoginState {
  const r = () => randomBytes(32).toString("base64url");
  return { state: r(), verifier: r(), nonce: r(), next: safeNext(next) };
}

/** Only same-site paths; anything else goes home. */
export function safeNext(next: string | null | undefined): string {
  return next?.startsWith("/") &&
    !next.startsWith("//") &&
    !next.startsWith("/\\")
    ? next
    : "/";
}

export function authorizeUrl(
  c: OidcConfig,
  s: LoginState,
  redirectUri: string,
): string {
  const u = new URL(`${c.publicUrl}/application/o/authorize/`);
  u.search = new URLSearchParams({
    response_type: "code",
    client_id: c.clientId,
    redirect_uri: redirectUri,
    scope: "openid email profile",
    state: s.state,
    nonce: s.nonce,
    code_challenge: createHash("sha256").update(s.verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  return u.toString();
}

type UserInfo = {
  email?: string;
  name?: string;
  preferred_username?: string;
  groups?: string[];
};

/** Map Authentik's userinfo to a Showroom viewer: the team group means team, anyone else is a client. */
export function viewerFrom(
  info: UserInfo,
  teamGroup: string,
): Viewer | undefined {
  const email = (info.email ?? "").trim().toLowerCase();
  if (!email.includes("@")) return undefined;
  return {
    email,
    name: info.name || info.preferred_username || email,
    role: info.groups?.includes(teamGroup) ? "team" : "client",
    via: "authentik",
  };
}

/** Swap the code for tokens over the back channel, then read who signed in. */
export async function finishLogin(
  c: OidcConfig,
  code: string,
  verifier: string,
  redirectUri: string,
  fetcher: typeof fetch = fetch,
) {
  const tokenRes = await fetcher(`${c.internalUrl}/application/o/token/`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: c.clientId,
      client_secret: c.clientSecret,
      code_verifier: verifier,
    }),
  });
  if (!tokenRes.ok)
    throw new Error(`Authentik refused the sign-in code (${tokenRes.status})`);
  const { access_token } = (await tokenRes.json()) as { access_token?: string };
  if (!access_token) throw new Error("Authentik returned no access token");
  const infoRes = await fetcher(`${c.internalUrl}/application/o/userinfo/`, {
    headers: { Authorization: `Bearer ${access_token}` },
  });
  if (!infoRes.ok)
    throw new Error(`Authentik userinfo failed (${infoRes.status})`);
  const viewer = viewerFrom((await infoRes.json()) as UserInfo, c.teamGroup);
  if (!viewer) throw new Error("Your Authentik account has no email address");
  return viewer;
}

type Env = Record<string, string | undefined>;
