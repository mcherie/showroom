import type { Adapter } from "../types";

type Deployment = {
  sha: string;
  environment: string;
  created_at: string;
  statuses_url: string;
};
type Run = {
  name: string;
  path: string;
  head_sha: string;
  conclusion: string | null;
  status: string;
  created_at: string;
  html_url: string;
};

const DEPLOY_WORKFLOW = /deploy|release|publish|ship/i;

function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const deploys: Adapter = {
  name: "deploys",
  label: "Deploys",
  phase: "collect",
  async run(ctx) {
    const drafts = [...ctx.drafts.values()];
    const bySha = new Map(
      drafts
        .filter((d) => d.meta.mergeSha)
        .map((d) => [d.meta.mergeSha as string, d]),
    );
    const times = drafts
      .map((d) => d.mergedAt?.toISOString().slice(0, 10))
      .filter(Boolean)
      .sort() as string[];
    if (!times.length)
      return {
        adapter: "deploys",
        status: "ok",
        found: 0,
        summary: "No changes to match",
        gaps: [],
      };
    const from = times[0] as string;
    const to = addDays(times[times.length - 1] as string, 3);

    // GitHub deployments
    const deployments = await ctx.gh.paginate<Deployment>(
      `/repos/${ctx.owner}/${ctx.repo}/deployments`,
      {},
      3,
    );
    for (const dep of deployments) {
      const d = bySha.get(dep.sha);
      if (!d) continue;
      d.meta.deploys = [
        ...(d.meta.deploys ?? []),
        {
          via: "GitHub deployment",
          environment: dep.environment,
          at: dep.created_at,
          status: "created",
        },
      ];
    }
    // Actions runs of deploy-like workflows, matched to merge commits
    const meta = await ctx.gh.get<{ default_branch: string }>(
      `/repos/${ctx.owner}/${ctx.repo}`,
    );
    const runs = await ctx.gh.paginate<Run>(
      `/repos/${ctx.owner}/${ctx.repo}/actions/runs`,
      {
        branch: meta.default_branch,
        created: `${from}..${to}`,
      },
      10,
    );
    const deployRuns = runs.filter(
      (r) => DEPLOY_WORKFLOW.test(r.name) || DEPLOY_WORKFLOW.test(r.path),
    );
    const workflows = new Set<string>();
    for (const run of deployRuns) {
      const d = bySha.get(run.head_sha);
      if (!d) continue;
      workflows.add(run.path.split("/").pop() ?? run.name);
      d.meta.deploys = [
        ...(d.meta.deploys ?? []),
        {
          via: run.name,
          at: run.created_at,
          status: run.conclusion ?? run.status,
          url: run.html_url,
        },
      ];
    }
    const deployed = drafts.filter((d) => d.meta.deploys?.length);
    const succeeded = deployed.filter((d) =>
      d.meta.deploys?.some(
        (x) => x.status === "success" || x.status === "created",
      ),
    );
    return {
      adapter: "deploys",
      status: "ok",
      found: deployed.length,
      summary: `${deployed.length} of ${drafts.length} changes reached a deploy (${succeeded.length} succeeded). ${deployments.length} GitHub deployments, ${deployRuns.length} deploy workflow runs${workflows.size ? ` (${[...workflows].join(", ")})` : ""}`,
      gaps: [
        ...(deployments.length === 0
          ? [
              {
                what: "No GitHub deployments",
                why: "The repo does not record deployments through GitHub",
                fix: "Deploy workflow runs are matched instead",
              },
            ]
          : []),
        ...(deployed.length < drafts.length
          ? [
              {
                what: `${drafts.length - deployed.length} changes have no matching deploy`,
                why: "No deploy run on their merge commit (runs can batch several merges, or the merge was squashed into a later run)",
                fix: "None needed when the next deploy run on the default branch includes them; check the repo's deploy history",
              },
            ]
          : []),
      ],
      details: { workflows: [...workflows] },
    };
  },
};
