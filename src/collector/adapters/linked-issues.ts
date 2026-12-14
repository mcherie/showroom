import { mapLimit } from "../github";
import type { Adapter, ChangeDraft } from "../types";

const CLOSING_QUERY = (numbers: number[]) =>
  `query($owner:String!,$repo:String!){repository(owner:$owner,name:$repo){${numbers
    .map(
      (n) =>
        `pr${n}:pullRequest(number:${n}){closingIssuesReferences(first:10){nodes{number title url}}}`,
    )
    .join(" ")}}}`;

/** `#123` and same-repo issue links in a PR body or commit message. */
export function issueRefs(text: string, owner: string, repo: string): number[] {
  const refs = new Set<number>();
  for (const m of text.matchAll(/(?:^|[\s(,])#(\d{1,6})\b/g))
    refs.add(Number(m[1]));
  const url = new RegExp(`github\\.com/${owner}/${repo}/issues/(\\d+)`, "gi");
  for (const m of text.matchAll(url)) refs.add(Number(m[1]));
  return [...refs];
}

export const linkedIssues: Adapter = {
  name: "linked-issues",
  label: "Linked issues",
  phase: "collect",
  async run(ctx) {
    const drafts = [...ctx.drafts.values()];
    const prs = drafts.filter((d) => d.origin === "pr" && d.number);
    // 1. Issues GitHub knows the PR closes.
    for (let i = 0; i < prs.length; i += 25) {
      const batch = prs.slice(i, i + 25);
      const data = await ctx.gh.graphql<{
        repository: Record<
          string,
          {
            closingIssuesReferences: {
              nodes: { number: number; title: string; url: string }[];
            };
          } | null
        >;
      }>(CLOSING_QUERY(batch.map((d) => d.number as number)), {
        owner: ctx.owner,
        repo: ctx.repo,
      });
      for (const d of batch) {
        const nodes =
          data.repository[`pr${d.number}`]?.closingIssuesReferences.nodes ?? [];
        d.linkedIssues = nodes.map((n) => ({
          number: n.number,
          title: n.title,
          url: n.url,
        }));
      }
    }
    // 2. Issues the description mentions; keep the ones that are issues, not PRs.
    const wanted = new Map<number, ChangeDraft[]>();
    for (const d of drafts) {
      const refs = issueRefs(
        `${d.title}\n${d.body}`,
        ctx.owner,
        ctx.repo,
      ).filter(
        (n) => n !== d.number && !d.linkedIssues.some((l) => l.number === n),
      );
      d.meta.issueRefsFromBody = refs;
      for (const n of refs) wanted.set(n, [...(wanted.get(n) ?? []), d]);
    }
    const failedRefs: number[] = [];
    let prRefs = 0;
    await mapLimit([...wanted.keys()], 6, async (n) => {
      try {
        const issue = await ctx.gh.get<{
          number: number;
          title: string;
          html_url: string;
          pull_request?: unknown;
        }>(`/repos/${ctx.owner}/${ctx.repo}/issues/${n}`);
        if (issue.pull_request) {
          prRefs++;
          return;
        }
        for (const d of wanted.get(n) ?? [])
          d.linkedIssues.push({
            number: issue.number,
            title: issue.title,
            url: issue.html_url,
          });
      } catch {
        failedRefs.push(n);
      }
    });
    const linked = drafts.filter((d) => d.linkedIssues.length > 0).length;
    const referencing = drafts.filter(
      (d) =>
        d.linkedIssues.length > 0 ||
        (d.meta.issueRefsFromBody?.length ?? 0) > 0,
    ).length;
    return {
      adapter: "linked-issues",
      status: failedRefs.length ? "partial" : "ok",
      found: linked,
      summary: `${referencing} of ${drafts.length} changes reference an issue or PR; ${linked} link an issue (${referencing - linked} name only other PRs)`,
      gaps: [
        ...(linked < drafts.length
          ? [
              {
                what: `${drafts.length - linked} changes link no issue`,
                why: "The PR names no issue it closes or mentions",
                fix: "The note is written from the PR title and description alone",
              },
            ]
          : []),
        ...(failedRefs.length
          ? [
              {
                what: `${failedRefs.length} references could not be read (#${failedRefs.join(", #")})`,
                why: "The number may point at another repo, or the issue was deleted or transferred",
                fix: "None needed; the note is written from the PR, and the reference stays in its description",
              },
            ]
          : []),
      ],
      details: { referencing, linked, prOnlyReferences: prRefs, failedRefs },
    };
  },
};
