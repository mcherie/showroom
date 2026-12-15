// @vitest-environment node
import { describe, expect, it } from "vitest";
import { inviteClient } from "./invite";

const env = {
  AUTHENTIK_URL: "http://idp:9000", APP_URL: "https://showroom.example.test",
  AUTHENTIK_CLIENT_ID: "showroom", AUTHENTIK_CLIENT_SECRET: "x", AUTHENTIK_API_TOKEN: "t",
};

/** A stand-in Authentik holding the given people. */
function idp(people: object[]) {
  const sent: { path: string; body?: Record<string, unknown> }[] = [];
  const fetcher = (async (url: string, init?: RequestInit) => {
    const u = new URL(url);
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    sent.push({ path: u.pathname, body });
    if (u.pathname.endsWith("/recovery/")) return Response.json({ link: "http://idp:9000/if/flow/showroom-set-password/?flow_token=abc" });
    if (body) return Response.json({ pk: 9, ...body, is_superuser: false, last_login: null }, { status: 201 });
    return Response.json({ results: people });
  }) as typeof fetch;
  return { fetcher, sent };
}

describe("inviting a client", () => {
  it("creates the person outside every group and gives a link on the app's own address", async () => {
    const { fetcher, sent } = idp([]);
    const r = await inviteClient({ email: " New@Client.test " }, env, fetcher);
    expect(r.created).toBe(true);
    const link = new URL(r.link ?? "");
    expect(link.origin + link.pathname).toBe("https://showroom.example.test/if/flow/showroom-set-password/");
    expect(link.searchParams.get("flow_token")).toBe("abc");
    const made = sent.find((s) => s.path === "/api/v3/core/users/" && s.body)?.body;
    expect(made).toMatchObject({ email: "new@client.test", username: "new@client.test" });
    expect(made).not.toHaveProperty("groups");
  });

  it("never makes a link for a team member or an administrator", async () => {
    for (const who of [{ groups_obj: [{ name: "showroom-team" }] }, { is_superuser: true }]) {
      const { fetcher, sent } = idp([{ pk: 1, email: "a@b.test", last_login: null, is_superuser: false, ...who }]);
      await expect(inviteClient({ email: "a@b.test", newLink: true }, env, fetcher)).rejects.toThrow(/on the team/);
      expect(sent.some((s) => s.path.endsWith("/recovery/"))).toBe(false);
    }
  });

  it("does not reset someone who already signs in, unless a new link is asked for", async () => {
    const { fetcher } = idp([{ pk: 1, email: "a@b.test", is_superuser: false, last_login: "2026-12-14T00:00:00Z" }]);
    expect(await inviteClient({ email: "a@b.test" }, env, fetcher)).toEqual({ created: false });
    expect((await inviteClient({ email: "a@b.test", newLink: true }, env, fetcher)).link).toBeTruthy();
  });
});
