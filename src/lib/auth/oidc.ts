/** Authentik OIDC settings (filled in at step 9). */
export function authentikConfigured(): boolean {
  return Boolean(
    process.env.AUTHENTIK_ISSUER &&
      process.env.AUTHENTIK_CLIENT_ID &&
      process.env.AUTHENTIK_CLIENT_SECRET,
  );
}
