import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { githubCache } from "@/db/schema";

export class GitHubError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

type FetchLike = typeof fetch;

export type GitHubOptions = {
  token?: string;
  db?: Db;
  fetch?: FetchLike;
  /** Never call GitHub; answer from the cache only. */
  cacheOnly?: boolean;
  baseUrl?: string;
};

/**
 * A small read-only GitHub REST + GraphQL client. Every response is cached in
 * Postgres with its ETag; a repeat request is conditional (a 304 costs no rate
 * limit) and a rate-limited request falls back to the cache.
 */
export class GitHub {
  private readonly fetch: FetchLike;
  private readonly base: string;
  stats = {
    requests: 0,
    cacheHits: 0,
    notModified: 0,
    rateLimitedFromCache: 0,
  };

  constructor(private readonly opts: GitHubOptions = {}) {
    this.fetch = opts.fetch ?? fetch;
    this.base = opts.baseUrl ?? "https://api.github.com";
  }

  private headers(extra: Record<string, string> = {}): Record<string, string> {
    return {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "showroom-collector",
      ...(this.opts.token
        ? { Authorization: `Bearer ${this.opts.token}` }
        : {}),
      ...extra,
    };
  }

  private async readCache(key: string) {
    if (!this.opts.db) return undefined;
    const [row] = await this.opts.db
      .select()
      .from(githubCache)
      .where(eq(githubCache.key, key));
    return row;
  }

  private async writeCache(key: string, etag: string | null, body: unknown) {
    if (!this.opts.db) return;
    await this.opts.db
      .insert(githubCache)
      .values({ key, etag, body: body as object, fetchedAt: new Date() })
      .onConflictDoUpdate({
        target: githubCache.key,
        set: { etag, body: body as object, fetchedAt: new Date() },
      });
  }

  /** GET a REST path (with query) and return parsed JSON. */
  async get<T>(
    path: string,
    params: Record<string, string | number> = {},
    accept?: string,
  ): Promise<T> {
    const url = new URL(path.startsWith("http") ? path : `${this.base}${path}`);
    for (const [k, v] of Object.entries(params))
      url.searchParams.set(k, String(v));
    const key = `GET ${url.toString()}${accept ? ` ${accept}` : ""}`;
    const cached = await this.readCache(key);
    if (this.opts.cacheOnly) {
      if (cached) {
        this.stats.cacheHits++;
        return cached.body as T;
      }
      throw new GitHubError(`not in cache: ${url.pathname}`, 0);
    }
    const headers = this.headers(accept ? { Accept: accept } : {});
    if (cached?.etag) headers["If-None-Match"] = cached.etag;
    this.stats.requests++;
    const res = await this.fetch(url, { headers });
    if (res.status === 304 && cached) {
      this.stats.notModified++;
      return cached.body as T;
    }
    if (isRateLimited(res)) {
      if (cached) {
        this.stats.rateLimitedFromCache++;
        return cached.body as T;
      }
      throw new GitHubError(`rate limited on ${url.pathname}`, res.status);
    }
    if (!res.ok)
      throw new GitHubError(
        `GitHub ${res.status} on ${url.pathname}`,
        res.status,
      );
    const body = (await res.json()) as T;
    await this.writeCache(key, res.headers.get("etag"), body);
    return body;
  }

  /** GET every page of a list endpoint (or `items` of a search). */
  async paginate<T>(
    path: string,
    params: Record<string, string | number> = {},
    maxPages = 10,
  ): Promise<T[]> {
    const out: T[] = [];
    for (let page = 1; page <= maxPages; page++) {
      const body = await this.get<
        T[] | { items?: T[]; workflow_runs?: T[]; check_runs?: T[] }
      >(path, {
        per_page: 100,
        ...params,
        page,
      });
      const items = Array.isArray(body)
        ? body
        : (body.items ?? body.workflow_runs ?? body.check_runs ?? []);
      out.push(...items);
      if (items.length < 100) break;
    }
    return out;
  }

  /** Run a GraphQL query; cached by its text and variables. */
  async graphql<T>(
    query: string,
    variables: Record<string, unknown> = {},
  ): Promise<T> {
    const key = `GQL ${createHash("sha256")
      .update(query + JSON.stringify(variables))
      .digest("hex")}`;
    const cached = await this.readCache(key);
    if (this.opts.cacheOnly) {
      if (cached) return cached.body as T;
      throw new GitHubError("graphql not in cache", 0);
    }
    this.stats.requests++;
    const res = await this.fetch(`${this.base}/graphql`, {
      method: "POST",
      headers: this.headers({ "Content-Type": "application/json" }),
      body: JSON.stringify({ query, variables }),
    });
    if (isRateLimited(res) && cached) {
      this.stats.rateLimitedFromCache++;
      return cached.body as T;
    }
    if (!res.ok)
      throw new GitHubError(`GitHub GraphQL ${res.status}`, res.status);
    const json = (await res.json()) as {
      data?: T;
      errors?: { message: string }[];
    };
    if (!json.data)
      throw new GitHubError(
        `GraphQL: ${json.errors?.[0]?.message ?? "no data"}`,
        200,
      );
    await this.writeCache(key, null, json.data);
    return json.data;
  }

  /** Download bytes (an image), following GitHub's signed asset URLs. Not cached. */
  async download(
    url: string,
  ): Promise<{ bytes: Buffer; contentType: string } | undefined> {
    if (this.opts.cacheOnly) return undefined;
    // A file committed to a repo is read through the contents API with the
    // read token, so it works for private repos. Signed asset URLs are
    // fetched as they are.
    const blob =
      url.match(
        /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/(?:blob|raw)\/([^/]+)\/([^?#]+)/,
      ) ??
      url.match(
        /^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/([^?#]+)/,
      );
    let target = url;
    let headers: Record<string, string> = {};
    if (blob) {
      const [, o, r, ref, path] = blob;
      target = `${this.base}/repos/${o}/${r}/contents/${path}?ref=${ref}`;
      headers = this.headers({ Accept: "application/vnd.github.raw" });
    } else if (
      /^https:\/\/github\.com\/user-attachments\//.test(url) &&
      this.opts.token
    ) {
      headers = { Authorization: `Bearer ${this.opts.token}` };
    }
    this.stats.requests++;
    const res = await this.fetch(target, { headers, redirect: "follow" });
    if (!res.ok) return undefined;
    return {
      bytes: Buffer.from(await res.arrayBuffer()),
      contentType:
        res.headers.get("content-type") ?? "application/octet-stream",
    };
  }
}

function isRateLimited(res: Response): boolean {
  return (
    res.status === 429 ||
    (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0")
  );
}

/** Run `fn` over `items` with at most `limit` in flight. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i] as T);
      }
    },
  );
  await Promise.all(workers);
  return out;
}
