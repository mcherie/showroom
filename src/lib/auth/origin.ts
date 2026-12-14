/**
 * The address browsers use for this app. Behind an ingress the request URL can be the pod's own,
 * so APP_URL wins, then the forwarded host, then the request URL.
 */
export function appOrigin(req: Request, env: Env = process.env): string {
  if (env.APP_URL) return env.APP_URL.replace(/\/$/, "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const proto =
    req.headers.get("x-forwarded-proto") ??
    new URL(req.url).protocol.replace(":", "");
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

type Env = Record<string, string | undefined>;
