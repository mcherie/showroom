import { mapLimit } from "../github";
import type { Adapter, ChangeDraft, GatherContext } from "../types";

type SearchItem = { number: number };
type PullDetail = {
  number: number;
  title: string;
  body: string | null;
  body_html?: string;
  html_url: string;
  user: { login: string } | null;
  merged_at: string | null;
  merge_commit_sha: string | null;
  head: { sha: string };
  base?: { sha: string };
  labels: { name: string }[];
};

/** Numbers of the merged PRs the release rule selects. */
async function findMergedPrNumbers(ctx: GatherContext): Promise<number[]> {
  const { gh, owner, repo, rule } = ctx;
  const base = `repo:${owner}/${repo} is:pr is:merged`;
  if (rule.kind === "dates" || rule.kind === "milestone") {
    const q =
      rule.kind === "dates"
        ? `${base} merged:${rule.from}..${rule.to}`
        : `${base} milestone:"${rule.milestone}"`;
    const items = await gh.paginate<SearchItem>("/search/issues", {
      q,
      sort: "created",
      order: "asc",
    });
    return items.map((i) => i.number);
  }
  // Tags: the commits between the two tags, and the PRs that merged them.
  const cmp = await gh.get<{ commits: { sha: string }[] }>(
    `/repos/${owner}/${repo}/compare/${encodeURIComponent(rule.fromTag)}...${encodeURIComponent(rule.toTag)}`,
  );
  const found = new Set<number>();
  await mapLimit(cmp.commits, 6, async (c) => {
    const pulls = await gh.get<{ number: number; merged_at: string | null }[]>(
      `/repos/${owner}/${repo}/commits/${c.sha}/pulls`,
    );
    for (const p of pulls) if (p.merged_at) found.add(p.number);
  });
  return [...found];
}

export const pullRequests: Adapter = {
  name: "pull-requests",
  label: "Merged pull requests",
  phase: "collect",
  async run(ctx) {
    const numbers = await findMergedPrNumbers(ctx);
    const details = await mapLimit(numbers, 6, (n) =>
      ctx.gh.get<PullDetail>(
        `/repos/${ctx.owner}/${ctx.repo}/pulls/${n}`,
        {},
        "application/vnd.github.full+json",
      ),
    );
    details.sort((a, b) =>
      (a.merged_at ?? "").localeCompare(b.merged_at ?? ""),
    );
    for (const pr of details) {
      const draft: ChangeDraft = {
        sourceKey: `pr:${pr.number}`,
        origin: "pr",
        number: pr.number,
        title: pr.title,
        body: pr.body ?? "",
        author: pr.user?.login,
        url: pr.html_url,
        mergedAt: pr.merged_at ? new Date(pr.merged_at) : undefined,
        labels: pr.labels.map((l) => l.name),
        files: [],
        linkedIssues: [],
        checks: [],
        meta: {
          headSha: pr.head.sha,
          baseSha: pr.base?.sha,
          mergeSha: pr.merge_commit_sha ?? undefined,
          bodyHtml: pr.body_html,
        },
      };
      ctx.drafts.set(draft.sourceKey, draft);
    }
    return {
      adapter: "pull-requests",
      status: "ok",
      found: details.length,
      summary: `${details.length} merged pull requests match the release rule`,
      gaps:
        details.length === 0
          ? [
              {
                what: "No merged pull requests",
                why: "The repo merged no PRs in this release",
                fix: "Commits on the default branch are used instead",
              },
            ]
          : [],
    };
  },
};
