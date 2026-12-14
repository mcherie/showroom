import { createHmac, timingSafeEqual } from "node:crypto";

/** Who is signed in. Team members run Showroom; clients review their own project's walkthroughs. */
export type Viewer = {
  email: string;
  name: string;
  role: "team" | "client";
  via: "authentik" | "dev";
};

export const SESSION_COOKIE = "showroom_session";
const MAX_AGE_S = 60 * 60 * 12;

function secret(): string {
  const s = process.env.AUTH_SECRET ?? process.env.SHOWROOM_SECRET_KEY;
  if (!s) throw new Error("AUTH_SECRET (or SHOWROOM_SECRET_KEY) is not set");
  return s;
}

const sign = (data: string, key = secret()) =>
  createHmac("sha256", key).update(data).digest("base64url");

/** A signed, expiring session value for the cookie. */
export function sealSession(v: Viewer, now = Date.now(), key?: string): string {
  const data = Buffer.from(
    JSON.stringify({ ...v, exp: Math.floor(now / 1000) + MAX_AGE_S }),
  ).toString("base64url");
  return `${data}.${sign(data, key)}`;
}

export function openSession(
  value: string | undefined,
  now = Date.now(),
  key?: string,
): Viewer | undefined {
  if (!value) return undefined;
  const [data, mac] = value.split(".");
  if (!data || !mac) return undefined;
  const want = Buffer.from(sign(data, key));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got))
    return undefined;
  try {
    const v = JSON.parse(
      Buffer.from(data, "base64url").toString(),
    ) as Viewer & { exp: number };
    if (v.exp * 1000 < now) return undefined;
    if (v.role !== "team" && v.role !== "client") return undefined;
    return { email: v.email, name: v.name, role: v.role, via: v.via };
  } catch {
    return undefined;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: MAX_AGE_S,
};

/** The development sign-in exists only where SHOWROOM_DEV_SIGNIN=1 (the local dev loop), never in a deployed build. */
export function devSignInEnabled(): boolean {
  return (
    process.env.SHOWROOM_DEV_SIGNIN === "1" &&
    !process.env.AUTHENTIK_ISSUER_REQUIRED
  );
}

/** Sign any small JSON value (the OIDC state cookie), valid for ttlS seconds. */
export function sealValue(
  value: unknown,
  ttlS: number,
  now = Date.now(),
): string {
  const data = Buffer.from(
    JSON.stringify({ v: value, exp: Math.floor(now / 1000) + ttlS }),
  ).toString("base64url");
  return `${data}.${sign(data)}`;
}

export function openValue<T>(
  sealed: string | undefined,
  now = Date.now(),
): T | undefined {
  if (!sealed) return undefined;
  const [data, mac] = sealed.split(".");
  if (!data || !mac) return undefined;
  const want = Buffer.from(sign(data));
  const got = Buffer.from(mac);
  if (want.length !== got.length || !timingSafeEqual(want, got))
    return undefined;
  try {
    const p = JSON.parse(Buffer.from(data, "base64url").toString()) as {
      v: T;
      exp: number;
    };
    return p.exp * 1000 < now ? undefined : p.v;
  } catch {
    return undefined;
  }
}
