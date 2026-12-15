import { GitHubError, mapLimit } from "../github";
import type { Adapter } from "../types";

type CheckRun = { name: string; conclusion: string | null };

export const checks: Adapter = {
  name: "checks",
  label: "Checks",
  phase: "collect",
  async run(ctx) {
    const drafts = [...ctx.drafts.values()];
    let failed = 0;
    let fromActions = false;
    // A fine-grained personal token cannot be given read access to checks, so when GitHub refuses
    // them, the Actions workflow runs of the same commit stand in (these need Actions: read).
    const checksOf = async (sha: string): Promise<CheckRun[]> => {
      if (!fromActions)
        try {
          return await ctx.gh.paginate<CheckRun>(
            `/repos/${ctx.owner}/${ctx.repo}/commits/${sha}/check-runs`,
            {},
            3,
          );
        } catch (e) {
          const refused =
            e instanceof GitHubError &&
            [403, 404].includes(e.status) &&
            !e.message.startsWith("rate limited");
          if (!refused) throw e;
          fromActions = true;
        }
      return ctx.gh.paginate<CheckRun>(
        `/repos/${ctx.owner}/${ctx.repo}/actions/runs`,
        { head_sha: sha },
        1,
      );
    };
    await mapLimit(drafts, 6, async (d) => {
      const sha = d.meta.headSha;
      if (!sha) return;
      try {
        const runs = await checksOf(sha);
        d.checks = runs.map((r) => ({
          name: r.name,
          conclusion: r.conclusion,
        }));
      } catch {
        failed++;
      }
    });
    const withChecks = drafts.filter((d) => d.checks.length > 0);
    const allGreen = withChecks.filter((d) =>
      d.checks.every(
        (c) =>
          c.conclusion === "success" ||
          c.conclusion === "skipped" ||
          c.conclusion === "neutral",
      ),
    );
    return {
      adapter: "checks",
      status: failed ? "partial" : "ok",
      found: withChecks.length,
      summary: `${withChecks.length} changes ran checks; ${allGreen.length} passed every check`,
      gaps: [
        ...(fromActions
          ? [
              {
                what: "Single checks not read; whole workflow runs are shown instead",
                why: "GitHub does not let a fine-grained personal token read checks",
                fix: "None needed; checks from outside GitHub Actions are not seen this way",
              },
            ]
          : []),
        ...(withChecks.length < drafts.length
          ? [
              {
                what: `${drafts.length - withChecks.length} changes have no check runs`,
                why: "No CI ran on the PR's last commit, or the commit is gone",
                fix: "Nothing to fix in Showroom; the walkthrough shows no check result for these",
              },
            ]
          : []),
        ...(failed
          ? [
              {
                what: `${failed} check lookups failed`,
                why: "GitHub refused the request",
                fix: "Run the gathering again; answers are cached, so only the failed lookups repeat",
              },
            ]
          : []),
      ],
    };
  },
};
