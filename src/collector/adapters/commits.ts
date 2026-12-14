import type { Adapter, ChangeDraft } from "../types";

type CommitItem = {
  sha: string;
  html_url: string;
  commit: {
    message: string;
    author: { name: string; date: string } | null;
    committer: { date: string } | null;
  };
  author: { login: string } | null;
  parents: { sha: string }[];
};

/** Repos without PRs: commits on the default branch become the changes. Runs only when no PR was found. */
export const commits: Adapter = {
  name: "commits",
  label: "Commits on the default branch",
  phase: "collect",
  async run(ctx) {
    if (ctx.drafts.size > 0) {
      return {
        adapter: "commits",
        status: "ok",
        found: 0,
        summary: "Not needed: the release has merged pull requests",
        gaps: [],
      };
    }
    const { gh, owner, repo, rule } = ctx;
    let list: CommitItem[] = [];
    if (rule.kind === "dates") {
      const meta = await gh.get<{ default_branch: string }>(
        `/repos/${owner}/${repo}`,
      );
      list = await gh.paginate<CommitItem>(`/repos/${owner}/${repo}/commits`, {
        sha: meta.default_branch,
        since: `${rule.from}T00:00:00Z`,
        until: `${rule.to}T23:59:59Z`,
      });
    } else if (rule.kind === "tags") {
      const cmp = await gh.get<{ commits: CommitItem[] }>(
        `/repos/${owner}/${repo}/compare/${encodeURIComponent(rule.fromTag)}...${encodeURIComponent(rule.toTag)}`,
      );
      list = cmp.commits;
    } else {
      return {
        adapter: "commits",
        status: "partial",
        found: 0,
        summary: "A milestone holds PRs, not commits",
        gaps: [
          {
            what: "No changes",
            why: "The milestone has no merged PRs",
            fix: "Use a date range or two tags",
          },
        ],
      };
    }
    const kept = list.filter((c) => c.parents.length < 2).reverse();
    for (const c of kept) {
      const [title = c.sha.slice(0, 7), ...rest] = c.commit.message.split("\n");
      const draft: ChangeDraft = {
        sourceKey: `commit:${c.sha}`,
        origin: "commit",
        sha: c.sha,
        title,
        body: rest.join("\n").trim(),
        author: c.author?.login ?? c.commit.author?.name,
        url: c.html_url,
        mergedAt: new Date(
          c.commit.committer?.date ?? c.commit.author?.date ?? Date.now(),
        ),
        labels: [],
        files: [],
        linkedIssues: [],
        checks: [],
        meta: { headSha: c.sha, mergeSha: c.sha },
      };
      ctx.drafts.set(draft.sourceKey, draft);
    }
    return {
      adapter: "commits",
      status: "ok",
      found: kept.length,
      summary: `${kept.length} commits on the default branch (${list.length - kept.length} merge commits left out)`,
      gaps: [],
    };
  },
};
