import { proxyToIdp } from "@/lib/auth/idp-proxy";

/** Authentik, through the app's own domain (see src/lib/auth/idp-proxy.ts). */
const handle = (req: Request) => proxyToIdp(req);

export {
  handle as DELETE,
  handle as GET,
  handle as HEAD,
  handle as OPTIONS,
  handle as PATCH,
  handle as POST,
  handle as PUT,
};
