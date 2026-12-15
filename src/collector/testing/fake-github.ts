import { png } from "./png";

/** A fake GitHub API for collector tests: routes by path, records calls. */
export type FakeRepo = {
  prs: {
    number: number;
    title: string;
    body?: string;
    labels?: string[];
    mergedAt: string;
    files: string[];
    closes?: { number: number; title: string }[];
  }[];
  commits?: { sha: string; message: string; date: string; files: string[] }[];
  issues?: { number: number; title: string }[];
  runs?: { name: string; path: string; head_sha: string; conclusion: string }[];
  /** Answer check-run requests as GitHub does to a fine-grained personal token. */
  refuseChecks?: boolean;
};

export function fakeGitHub(
  repo: FakeRepo,
  opts: { rateLimited?: () => boolean } = {},
) {
  const calls: string[] = [];
  const json = (
    body: unknown,
    status = 200,
    headers: Record<string, string> = {},
  ) =>
    new Response(JSON.stringify(body), {
      status,
      headers: {
        "content-type": "application/json",
        etag: `"${calls.length}"`,
        ...headers,
      },
    });

  const fetchImpl = async (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = new URL(
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
    );
    const path = url.pathname;
    calls.push(`${init?.method ?? "GET"} ${path}${url.search}`);
    if (opts.rateLimited?.())
      return json({ message: "rate limit" }, 403, {
        "x-ratelimit-remaining": "0",
      });
    const page = Number(url.searchParams.get("page") ?? "1");
    const pageOf = <T>(items: T[]) => (page === 1 ? items : []);

    if (path === "/graphql") {
      const body = JSON.parse(String(init?.body)) as { query: string };
      const nums = [...body.query.matchAll(/pr(\d+):/g)].map((m) =>
        Number(m[1]),
      );
      const repository: Record<string, unknown> = {};
      for (const n of nums) {
        const pr = repo.prs.find((p) => p.number === n);
        repository[`pr${n}`] = {
          closingIssuesReferences: {
            nodes: (pr?.closes ?? []).map((i) => ({
              ...i,
              url: `https://github.com/o/r/issues/${i.number}`,
            })),
          },
        };
      }
      return json({ data: { repository } });
    }
    if (path === "/search/issues")
      return json({
        total_count: repo.prs.length,
        items: pageOf(repo.prs.map((p) => ({ number: p.number }))),
      });
    if (path === "/repos/o/r") return json({ default_branch: "main" });
    let m = path.match(/^\/repos\/o\/r\/pulls\/(\d+)$/);
    if (m) {
      const pr = repo.prs.find((p) => p.number === Number(m?.[1]));
      if (!pr) return json({}, 404);
      return json({
        number: pr.number,
        title: pr.title,
        body: pr.body ?? "",
        body_html: `<p>${pr.body ?? ""}</p>`,
        html_url: `https://github.com/o/r/pull/${pr.number}`,
        user: { login: "dev" },
        merged_at: pr.mergedAt,
        merge_commit_sha: `merge${pr.number}`,
        head: { sha: `head${pr.number}` },
        labels: (pr.labels ?? []).map((name) => ({ name })),
      });
    }
    m = path.match(/^\/repos\/o\/r\/pulls\/(\d+)\/files$/);
    if (m) {
      const pr = repo.prs.find((p) => p.number === Number(m?.[1]));
      return json(
        pageOf(
          (pr?.files ?? []).map((filename) => ({
            filename,
            status: "modified",
            additions: 3,
            deletions: 1,
            patch: "+x",
          })),
        ),
      );
    }
    m = path.match(/^\/repos\/o\/r\/commits\/(\w+)\/check-runs$/);
    if (m && repo.refuseChecks) return json({}, 403);
    if (m)
      return json({
        total_count: 1,
        check_runs: pageOf([{ name: "ci", conclusion: "success" }]),
      });
    m = path.match(/^\/repos\/o\/r\/issues\/(\d+)$/);
    if (m) {
      const n = Number(m[1]);
      const issue = repo.issues?.find((i) => i.number === n);
      if (issue)
        return json({
          number: n,
          title: issue.title,
          html_url: `https://github.com/o/r/issues/${n}`,
        });
      if (repo.prs.some((p) => p.number === n))
        return json({
          number: n,
          title: "a pr",
          html_url: "",
          pull_request: {},
        });
      return json({}, 404);
    }
    if (path.startsWith("/repos/o/r/contents/"))
      return new Response(new Uint8Array(png(320, 200)), {
        status: 200,
        headers: { "content-type": "image/png" },
      });
    if (path === "/repos/o/r/deployments") return json([]);
    if (path === "/repos/o/r/actions/runs")
      return json({
        workflow_runs: pageOf(
          (repo.runs ?? [])
            .filter((r) => {
              const sha = url.searchParams.get("head_sha");
              return !sha || r.head_sha === sha;
            })
            .map((r) => ({
              ...r,
              status: "completed",
              created_at: "2026-12-02T00:00:00Z",
              html_url: "https://x",
            })),
        ),
      });
    if (path === "/repos/o/r/commits") {
      return json(
        pageOf(
          (repo.commits ?? []).map((c) => ({
            sha: c.sha,
            html_url: `https://github.com/o/r/commit/${c.sha}`,
            commit: {
              message: c.message,
              author: { name: "dev", date: c.date },
              committer: { date: c.date },
            },
            author: { login: "dev" },
            parents: [{ sha: "p" }],
          })),
        ),
      );
    }
    m = path.match(/^\/repos\/o\/r\/commits\/(\w+)$/);
    if (m) {
      const c = repo.commits?.find((x) => x.sha === m?.[1]);
      return json({
        files: (c?.files ?? []).map((filename) => ({
          filename,
          status: "modified",
          additions: 1,
          deletions: 0,
          patch: "+y",
        })),
      });
    }
    return json({ message: `fake: no route for ${path}` }, 404);
  };
  return { fetch: fetchImpl as typeof fetch, calls };
}
