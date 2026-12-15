import { appOrigin } from "./origin";

/** Authentik's paths the app forwards, so browsers reach sign-in on the app's own domain. */
export const IDP_PREFIXES = [
  "/if/",
  "/api/v3/",
  "/static/",
  "/application/",
  "/media/",
  "/flows/",
  "/source/",
  "/-/",
] as const;

const HOP = new Set([
  "host",
  "connection",
  "keep-alive",
  "transfer-encoding",
  "upgrade",
  "content-length",
  "content-encoding",
]);

/** Forward a request to Authentik (AUTHENTIK_URL, in-cluster) and pass its answer back untouched. */
export async function proxyToIdp(
  req: Request,
  env: Record<string, string | undefined> = process.env,
): Promise<Response> {
  const base = env.AUTHENTIK_URL?.replace(/\/$/, "");
  const url = new URL(req.url);
  if (!base || !IDP_PREFIXES.some((p) => url.pathname.startsWith(p)))
    return new Response("Not found", { status: 404 });
  const origin = new URL(appOrigin(req, env));
  const headers = new Headers();
  req.headers.forEach((v, k) => {
    if (!HOP.has(k)) headers.set(k, v);
  });
  // fetch decodes gzip and br but not every encoding a browser offers (zstd), and the decoded
  // body goes back without Content-Encoding, so ask only for what fetch can decode.
  headers.set("accept-encoding", "gzip, br");
  headers.set("x-forwarded-host", origin.host);
  headers.set("x-forwarded-proto", origin.protocol.replace(":", ""));
  const hasBody = !["GET", "HEAD"].includes(req.method);
  const res = await fetch(`${base}${url.pathname}${url.search}`, {
    method: req.method,
    headers,
    body: hasBody ? await req.arrayBuffer() : undefined,
    redirect: "manual",
  });
  const out = new Headers();
  res.headers.forEach((v, k) => {
    if (!HOP.has(k) && k !== "set-cookie") out.set(k, v);
  });
  for (const c of res.headers.getSetCookie()) out.append("set-cookie", c);
  return new Response(req.method === "HEAD" ? null : res.body, {
    status: res.status,
    statusText: res.statusText,
    headers: out,
  });
}
