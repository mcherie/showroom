import { oidcConfig } from "./oidc";

type Env = Record<string, string | undefined>;
type IdpUser = {
  pk: number;
  email: string;
  username: string;
  is_superuser: boolean;
  last_login: string | null;
  groups_obj?: { name: string }[] | null;
};

/** How long a one-time link works if nobody opens it. */
export const LINK_DAYS = 3;

export type Invite = {
  /** One-time link to set a password and sign in; absent when the person already signs in here. */
  link?: string;
  created: boolean;
};

export function invitesConfigured(env: Env = process.env): boolean {
  return Boolean(oidcConfig(env) && env.AUTHENTIK_API_TOKEN);
}

/**
 * Create a client in Showroom's Authentik (never in the team group) and make a one-time link for
 * them. A person who has signed in before gets a link only with `newLink`, since using it replaces
 * their password. Team members and administrators never get one from here.
 */
export async function inviteClient(
  input: { email: string; name?: string; newLink?: boolean },
  env: Env = process.env,
  fetcher: typeof fetch = fetch,
): Promise<Invite> {
  const config = oidcConfig(env);
  const token = env.AUTHENTIK_API_TOKEN;
  if (!config || !token)
    throw new Error(
      "Inviting needs AUTHENTIK_API_TOKEN, which is not set here",
    );
  const email = input.email.trim().toLowerCase();
  const api = async <T>(path: string, body?: object): Promise<T> => {
    const res = await fetcher(`${config.internalUrl}/api/v3${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    if (!res.ok)
      throw new Error(`Authentik refused the invite (HTTP ${res.status})`);
    return (await res.json()) as T;
  };
  const find = async (by: "username" | "email") =>
    (
      await api<{ results: IdpUser[] }>(
        `/core/users/?${new URLSearchParams({ [by]: email })}`,
      )
    ).results[0];

  let user = (await find("email")) ?? (await find("username"));
  const created = !user;
  if (
    user?.is_superuser ||
    user?.groups_obj?.some((g) => g.name === config.teamGroup)
  )
    throw new Error(
      "That person is on the team, so they already see every project",
    );
  if (!user)
    user = await api<IdpUser>("/core/users/", {
      username: email,
      email,
      name: input.name?.trim() || email,
      type: "external",
      path: "clients",
      is_active: true,
    });
  if (user.last_login && !input.newLink) return { created };
  const made = await api<{ link: string }>(`/core/users/${user.pk}/recovery/`, {
    token_duration: `days=${LINK_DAYS}`,
  });
  // Authentik builds the link with its in-cluster address; only the path and token are kept.
  const from = new URL(made.link);
  const link = new URL(from.pathname, config.publicUrl);
  link.searchParams.set(
    "flow_token",
    from.searchParams.get("flow_token") ?? "",
  );
  link.searchParams.set("next", "/auth/login?next=/");
  return { link: link.href, created };
}
