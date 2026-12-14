# Update: Report Claude Code Review Cost to PostHog

**Date:** May 21, 2026
**Affects:** `.github/workflows/claude-code-review.yml`, new `.github/scripts/report-claude-cost.ts`
**Skip if:** You don't want to track Claude review cost in PostHog.

## Summary

A single Claude code review can cost anywhere from a few cents to several dollars depending on diff size, model, and turn count. Without a meter, cost regressions (an Opus 4.7 default that snuck in, a wandering `@review` loop) only show up in the monthly bill. Iron Spector wires the review's execution output to PostHog so every PR posts a `claude_code_action_completed` event you can query by repo, branch, model, and num_turns.

This is opt-in. Add the step plus script to your repo, set one secret, and you're done. Pair it with the model pin from `2026-05-21-claude-review-model-pin.md`: the pin is the cost floor, this is the visibility layer on top.

## What Changed

Three additions: a new step in the review workflow, a new script the step calls, and one secret.

### 1. New step in `.github/workflows/claude-code-review.yml`

Add this after the `Run Claude Code Review` step:

```yaml
      - name: Setup bun
        uses: oven-sh/setup-bun@v2
        if: always() && steps.claude-review.outputs.execution_file != ''
      - name: Report Claude cost to PostHog
        if: always() && steps.claude-review.outputs.execution_file != ''
        env:
          EXECUTION_FILE: ${{ steps.claude-review.outputs.execution_file }}
          POSTHOG_API_KEY: ${{ secrets.POSTHOG_API_KEY }}
        run: bun run .github/scripts/report-claude-cost.ts
```

Also flip `show_full_output: "true"` on the `claude-code-action` step so the execution file is emitted as an output the post-step can read:

```yaml
        with:
          anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
          show_full_output: "true"
          # ... rest of the existing config
```

**The step `id:` matters.** The post-step reads `steps.claude-review.outputs.execution_file`. If you rename the action step's `id:` to something else, update the expression and the `if:` to match. A mismatch fails silently: the guard skips the step, no PostHog event posts, and there's no error to spot.

The `if: always()` ensures the step runs even if Claude's review itself errored out (you still want a record of the cost). The `execution_file != ''` guard skips when the action didn't run at all (e.g. permission gating).

`setup-bun` is added explicitly rather than relying on `claude-code-action`'s internal bun install. The action does install bun, but that's an undocumented implementation detail that could change across version bumps. One extra action step is worth the robustness.

### 2. New script `.github/scripts/report-claude-cost.ts`

```typescript
import { readFileSync } from "node:fs";

const executionFile = process.env.EXECUTION_FILE;
const posthogApiKey = process.env.POSTHOG_API_KEY;
const posthogHost = process.env.POSTHOG_HOST || "https://us.i.posthog.com";

if (!executionFile || !posthogApiKey) {
	console.log("Missing EXECUTION_FILE or POSTHOG_API_KEY, skipping.");
	process.exit(0);
}

let data: Record<string, unknown>;
try {
	// The execution file is a JSON array of Turn objects.
	// The result summary has type: "result" and contains cost data.
	const turns: Record<string, unknown>[] = JSON.parse(
		readFileSync(executionFile, "utf-8"),
	);
	const result = turns.findLast((t) => t.type === "result");
	if (!result) {
		console.log("No result entry found in execution file.");
		process.exit(0);
		// Unreachable: process.exit() returns `never`, so TypeScript already
		// narrows `result` to non-nullable below. This throw is a belt-and-
		// suspenders runtime guard in case process.exit is mocked or stubbed
		// (e.g. in tests); do not delete it.
		throw new Error("unreachable");
	}
	data = result;
} catch (err) {
	const message = err instanceof Error ? err.message : String(err);
	console.log(`Could not process execution file ${executionFile}: ${message}`);
	process.exit(0);
}

const response = await fetch(`${posthogHost.replace(/\/$/, "")}/capture/`, {
	method: "POST",
	headers: { "Content-Type": "application/json" },
	body: JSON.stringify({
		api_key: posthogApiKey,
		event: "claude_code_action_completed",
		distinct_id: `ci-${process.env.GITHUB_REPOSITORY}`,
		properties: {
			workflow: process.env.GITHUB_WORKFLOW,
			repo: process.env.GITHUB_REPOSITORY,
			branch: process.env.GITHUB_REF_NAME,
			trigger: process.env.GITHUB_EVENT_NAME,
			run_id: process.env.GITHUB_RUN_ID,
			run_url: `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}/actions/runs/${process.env.GITHUB_RUN_ID}`,
			total_cost_usd: data.total_cost_usd ?? 0,
			duration_ms: data.duration_ms ?? 0,
			num_turns: data.num_turns ?? 0,
			model: data.model ?? "unknown",
			is_error: data.is_error ?? false,
			subtype: data.subtype ?? "unknown",
		},
	}),
});

if (response.ok) {
	console.log(`Reported cost $${data.total_cost_usd} to PostHog`);
} else {
	console.log(`PostHog capture failed: ${response.status}`);
}
```

The script reads the execution file the action emits (a JSON array of turn objects), pulls the final `type: "result"` entry containing cost data, and POSTs to PostHog's `/capture/` endpoint. It exits 0 on any input issue so a missing file or missing key never fails the workflow.

### 3. Secret

In repo Settings → Secrets and variables → Actions, add `POSTHOG_API_KEY`. Use a project-scoped key, not the personal API key.

Optional env var: set `POSTHOG_HOST` in the workflow step if you're on the EU instance or self-hosted.

## How to verify

After the next PR-open run:

1. Job logs end with `Reported cost $X.XX to PostHog`.
2. In PostHog, query the `claude_code_action_completed` event. Properties to watch:
   - `model`: should match the `--model` set in `claude_args` (with `--model sonnet`, a Sonnet ID such as `claude-sonnet-5-5`). If you see an Opus ID here, often with a `[1m]` suffix, your model setting isn't taking effect.
   - `total_cost_usd`: the dollar cost of the run.
   - `num_turns`: how many conversation turns the action used. A creep toward your `--max-turns` ceiling is a signal that prompts or context are bloating.

Useful insight queries:
- Cost per repo per week (catch a single repo dominating spend)
- p50/p95 of `total_cost_usd` over the last 30 days (catch creep)
- Count of runs grouped by `model` (catch unintended model swaps)

## Reference

Working setup: `rangle/ironspector:.github/workflows/claude-code-review.yml` plus `rangle/ironspector:.github/scripts/report-claude-cost.ts`.
