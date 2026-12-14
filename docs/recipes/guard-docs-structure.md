# Guarding Documentation Structure and Quality

Agents write documentation faster than anyone reviews its structure. A PR arrives carrying a new tree of generated prose, every check passes because nothing it touched was code, and a directory nobody agreed to is in `main`. Directories are permanent in a way files are not: once one exists, everything after it is "just adding a file to the folder".

This recipe adds a CI check that asks two questions about every PR touching prose, and treats them very differently.

| Question | Verdict | Why |
|---|---|---|
| Does this PR create a directory nobody agreed to? | **Blocks the merge** | Anchored to a fact: the directory does not exist at the merge base |
| Is the documentation getting harder to use? | **Advisory, never blocks** | A judgment, and judgments belong to people |

It runs [OpenCode](https://opencode.ai) headless against a small prepared brief, using a fast model on OpenRouter. A PR that changes no prose and creates no directory never reaches the model and costs nothing.

## How it works

Two layers, and the split is the whole design.

**A deterministic pass establishes the facts.** A directory is new when it does not exist at the merge base. Which prose files changed, and what the diff is, are likewise just git. No model is involved, so none of this can be hallucinated.

**One model call judges what cannot be computed.** Whether a decision authorizes the new directory, and whether the prose is getting worse. The model is told the facts and forbidden from re-deriving them, so the blocking verdict stays anchored to something checkable even though a model produced it.

There is no codeword. The model reads the PR description and decides whether it points at a real decision, so "we agreed this in the 2026-08-04 sync" works as well as any magic phrase. An earlier version of this check matched a literal `Decision:` line and it was a mistake: `**Decision:**` and `- Decision:` both failed the regex silently, and those are the two forms anyone writing markdown reaches for first.

## Prerequisites

- GitHub Actions (a Forgejo/Gitea variant is in Appendix A)
- An [OpenRouter](https://openrouter.ai) account and API key

## Step 1: Add the API key as a repository secret

```bash
gh secret set OPENROUTER_API_KEY --body "sk-or-v1-..."
```

Or via **Settings → Secrets and variables → Actions → New repository secret**, named `OPENROUTER_API_KEY`.

`GITHUB_TOKEN` is provided automatically and needs no setup.

## Step 2: Add the workflow

Create `.github/workflows/docs-guard.yml`:

```yaml
name: Docs Guard

# Two questions about a documentation change, asked on every PR that touches
# prose. One of them can fail the check; the other never can.
#
#   1. Does this PR invent a directory nobody agreed to?  Blocking.
#   2. Is the documentation itself getting harder to use?  Advisory.
#
# The case that prompted it: a PR added docs/audits/2026-07-25/ with six
# agent-generated reports and went green through fourteen passing checks,
# because nothing it touched was code. Nobody had agreed the project wanted a
# docs/audits/ at all. Directories are permanent in a way files are not. Once
# one exists, everything after it is "just adding a file to the folder", and
# agents generate prose faster than anyone reviews structure.
#
# Why the second question never blocks. Documentation has two kinds of
# quality. Functional quality (accuracy, completeness, consistency) is
# measured against the world and can be asserted. Deep quality (flow, fit,
# whether it feels good to read) is judged subjectively, and a confident score
# on a subjective property stops a person from making the judgment
# themselves. So the model reports what a reader would run into and hands the
# call over.
#
# Structure: a deterministic pass establishes the facts (which directories are
# new, which prose changed, what the diff is), then one model call answers
# both questions against those facts. Whether a directory is new is never the
# model's to get wrong, and the blocking verdict stays anchored to something
# checkable.
#
# There is no magic phrase to learn. The model reads the PR description and
# decides whether it points at a real decision, so "we agreed this in the
# Wednesday sync" works as well as any codeword would. The `docs-approved`
# label remains as a hard override that skips the check entirely.

on:
  pull_request:
    # `edited` matters: the PR description is an input to the verdict, since
    # that is where a decision gets referenced. Without it, someone who is
    # blocked, adds the reference, and waits sits on a red check forever with
    # no idea why, because nothing re-runs until the next push.
    types: [opened, synchronize, edited]

concurrency:
  group: ${{ github.workflow }}-${{ github.event.pull_request.number }}
  cancel-in-progress: true

jobs:
  docs-guard:
    runs-on: ubuntu-latest
    permissions:
      contents: read
      pull-requests: write
      issues: write

    env:
      # Where this project records decisions. Tuning the guard for your repo is
      # an edit to these two values, not to the prompt. Add wherever your
      # conventions actually live: an ADR folder, a design-docs index, an RFC
      # directory.
      DECISION_SURFACES: "AGENTS.md, README.md, docs/AGENTS.md, docs/*.md, .claude/rules/*.md"

      # Parents whose whole purpose is to hold one directory per thing. A new
      # child here IS the established convention, so it is never a finding.
      # Get this list wrong and the guard cries wolf on routine work, which is
      # the fastest way to get it disabled. Add every such parent you have.
      EXPECTED_PARENTS: ".claude/skills"

      # Trees that hold code. New directories inside these are feature work and
      # never a documentation finding, however much prose they happen to
      # contain. Without this, src/content/blog/ full of MDX posts reads as an
      # undocumented docs directory and gets blocked.
      CODE_ROOTS: "src"

      MODEL: openrouter/google/gemini-3.6-flash
      MAX_DIFF_BYTES: "200000"

    steps:
      - name: Checkout repository
        uses: actions/checkout@v4
        with:
          # Full history: the merge base is the basis of every fact below.
          fetch-depth: 0

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Establish the facts
        id: gather
        env:
          BASE_REF: ${{ github.event.pull_request.base.ref }}
          PR_TITLE: ${{ github.event.pull_request.title }}
          PR_BODY: ${{ github.event.pull_request.body }}
          PR_LABELS: ${{ join(github.event.pull_request.labels.*.name, ',') }}
        run: |
          set -euo pipefail

          git fetch --no-tags --quiet origin "+refs/heads/${BASE_REF}:refs/remotes/origin/${BASE_REF}"
          MERGE_BASE="$(git merge-base "origin/${BASE_REF}" HEAD)"
          echo "merge base: ${MERGE_BASE}"

          cat > "${RUNNER_TEMP}/gather.mjs" <<'JS'
          import { execFileSync } from "node:child_process";
          import { writeFileSync } from "node:fs";

          const git = (...args) =>
            execFileSync("git", args, { encoding: "utf8", maxBuffer: 256 << 20 });
          const lines = (s) => s.split("\n").filter((l) => l.length > 0);

          const BASE = process.env.MERGE_BASE;
          const TMP = process.env.RUNNER_TEMP;
          const CAP = Number(process.env.MAX_DIFF_BYTES || 200000);

          // Vendored and generated trees are not authored, so nothing in them
          // carries a decision to look for or prose worth assessing.
          const IGNORED = /^(node_modules|\.next|dist|build|coverage|\.turbo|drizzle\/meta)\//;
          const PROSE = /\.(md|mdx|txt|rst|adoc)$/i;

          const baseDirs = new Set(lines(git("ls-tree", "-rd", "--name-only", BASE)));

          // --no-renames so that reorganising existing docs into a new tree
          // registers as an addition rather than dissolving into renames.
          const added = lines(
            git("diff", "--diff-filter=A", "--no-renames", "--name-only", BASE, "HEAD"),
          ).filter((f) => !IGNORED.test(f));

          // Attribute each added file to the shallowest ancestor directory that
          // did not exist at the merge base. docs/audits/2026-07-25/README.md
          // reports as docs/audits, the root someone actually invented, not the
          // dated leaf underneath it.
          const roots = new Map();
          for (const file of added) {
            const parts = file.split("/");
            for (let i = 1; i < parts.length; i++) {
              const dir = parts.slice(0, i).join("/");
              if (baseDirs.has(dir)) continue;
              if (!roots.has(dir)) roots.set(dir, []);
              roots.get(dir).push(file);
              break;
            }
          }

          const expected = new Set(
            (process.env.EXPECTED_PARENTS || "").split(",").map((s) => s.trim()).filter(Boolean),
          );
          const parentOf = (dir) => (dir.includes("/") ? dir.slice(0, dir.lastIndexOf("/")) : "");

          // Trees where a new directory is always ordinary feature work, even
          // when everything in it happens to be prose. Without this, an MDX
          // content route or a co-located README-only folder reads as an
          // undocumented docs directory and gets blocked.
          const codeRoots = (process.env.CODE_ROOTS || "")
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
          const insideCode = (dir) => codeRoots.some((r) => dir.startsWith(`${r}/`));

          // In scope: anything under docs/, any new top-level directory, and any
          // new directory that is nothing but prose. A brand new top-level
          // directory still counts even if it is named in CODE_ROOTS, because
          // creating one is structural whatever it later holds.
          const inScope = ([root, files]) =>
            !expected.has(parentOf(root)) &&
            !insideCode(root) &&
            (!root.includes("/") ||
              root === "docs" ||
              root.startsWith("docs/") ||
              files.every((f) => PROSE.test(f)));

          const newDirs = [...roots].filter(inScope).sort(([a], [b]) => a.localeCompare(b));

          // Every prose file the PR adds or edits, which is what question 2 reads.
          const prose = lines(
            git("diff", "--diff-filter=AM", "--no-renames", "--name-only", BASE, "HEAD"),
          ).filter((f) => !IGNORED.test(f) && PROSE.test(f));

          const labels = (process.env.PR_LABELS || "").split(",").map((l) => l.trim());
          const override = labels.includes("docs-approved");
          const review = !override && (newDirs.length > 0 || prose.length > 0);

          writeFileSync(
            process.env.GITHUB_OUTPUT,
            [
              `review=${review ? "yes" : "no"}`,
              `new_dirs=${newDirs.map(([r]) => r).join(" ")}`,
              `prose_count=${prose.length}`,
            ].join("\n") + "\n",
            { flag: "a" },
          );

          console.log(
            `review=${review} new-directories=${newDirs.length} prose-files=${prose.length} override=${override}`,
          );
          for (const [root, files] of newDirs) {
            console.log(`  new directory ${root}/ (${files.length} added files)`);
          }
          if (!review) process.exit(0);

          const stat = prose.length
            ? git("diff", "--numstat", "--no-renames", BASE, "HEAD", "--", ...prose).trim()
            : "";
          let diff = prose.length ? git("diff", "--no-renames", BASE, "HEAD", "--", ...prose) : "";
          const truncated = diff.length > CAP;
          if (truncated) diff = diff.slice(0, CAP);

          const brief = [
            "# Documentation change brief",
            "",
            `PR title: ${process.env.PR_TITLE || "(none)"}`,
            "",
            "## New directories introduced by this PR",
            "",
            newDirs.length === 0
              ? "None. Question 1 is not applicable."
              : newDirs
                  .map(([root, files]) =>
                    [
                      `### ${root}/`,
                      "",
                      ...files.slice(0, 40).map((f) => `- ${f}`),
                      files.length > 40 ? `- ...and ${files.length - 40} more` : null,
                    ]
                      .filter((l) => l !== null)
                      .join("\n"),
                  )
                  .join("\n\n"),
            "",
            "## PR description as written by the author",
            "",
            (process.env.PR_BODY || "").trim() || "(empty)",
            "",
            "## Prose files changed (added lines, removed lines, path)",
            "",
            stat || "(none)",
            "",
            "## Documentation that already exists at the merge base",
            "",
            [...baseDirs]
              .filter((d) => !d.includes("/") || d.startsWith("docs/"))
              .sort()
              .map((d) => `- ${d}/`)
              .join("\n") || "(none)",
            "",
            "## The prose diff",
            truncated ? `(truncated at ${CAP} bytes; assess what is shown)` : "",
            "",
            "```diff",
            diff || "(no prose changes)",
            "```",
            "",
          ].join("\n");
          writeFileSync(`${TMP}/brief.md`, brief);
          console.log(`brief: ${brief.length} bytes`);
          JS

          MERGE_BASE="$MERGE_BASE" node "${RUNNER_TEMP}/gather.mjs"

      - name: Install OpenCode
        if: steps.gather.outputs.review == 'yes'
        # Pinned so a new release cannot change the review unannounced. If
        # another workflow installs the CLI with npm, keep both on one version.
        run: npm install -g opencode-ai@1.19.5

      - name: Review the documentation change
        id: review
        if: steps.gather.outputs.review == 'yes'
        env:
          OPENROUTER_API_KEY: ${{ secrets.OPENROUTER_API_KEY }}
        run: |
          set -euo pipefail

          cat > "${RUNNER_TEMP}/prompt.txt" <<'PROMPT'
          You are reviewing the documentation change in a pull request on a
          Next.js application repository. Read the root AGENTS.md for what this
          project is before judging anything about its documentation.

          The attached brief holds the facts, already established: which
          directories this PR creates that do not exist on the base branch,
          which prose files it adds or edits, and the diff of those files. Do
          not re-derive them. Read repo files only for the citation work below.

          Answer two questions.

          == QUESTION 1: NEW DIRECTORIES (this one can fail the check) ==

          If the brief lists no new directories, the verdict is not_applicable.

          Otherwise: does an established decision authorize them? A decision
          counts if either

            (a) it already exists in this repository, in one of:
          DECISION_SURFACES_PLACEHOLDER
                Read those files. It must name the directory, or name a
                convention that plainly covers it. Cite file and section.

            (b) the PR description references a specific, checkable decision: a
                dated discussion, an issue or bead ID, a named person's
                approval, a linked thread. Phrasing does not matter and there
                is no required format. Specificity is the whole test.

          These do NOT count:
            - The PR arguing the directory is a good idea, however well.
            - A file added by this same PR that describes the new directory.
            - The content being useful, well organised, or well written.
            - Your own sense that the structure seems reasonable.

          Allow only if you can point at (a) or (b). Otherwise block. Never
          invent a citation. A wrong one is worse than a block.

          == QUESTION 2: DOCUMENTATION QUALITY (this one never fails the check) ==

          Documentation serves four needs, and mixing them in one document is
          the most common reason docs are correct and still unusable:

            tutorial     learning, by doing     "can you teach me to...?"
            how-to       a goal, at work        "how do I...?"
            reference    information, at work   "what is...?"
            explanation  understanding, study   "why...?"

          Assess the changed prose for:
            - Type mixing. Route each changed document, then route its
              sections. Where a section disagrees with its document, that is
              the finding.
            - Functional quality: accuracy, completeness, consistency. Assert
              these and cite the exact place. Check claims against the repo
              where you can.
            - Redundancy: content that restates what another doc already says.
            - Weight: length out of proportion to what is being documented.

          Do NOT score how it feels to read. Flow, elegance and fit are judged
          by a person, not measured. Describe what a reader would run into and
          leave the call to them. Never emit a rating for a subjective
          property.

          Say plainly when the documentation is fine. Manufacturing findings to
          look thorough trains the reader to discount the next review.

          Mark each finding "verified" when you checked it against a file and
          "inferred" when it is a reading. Do not present them alike.

          == OUTPUT ==

          Respond with nothing but a single fenced json block:

          ```json
          {
            "directories": {
              "verdict": "block" | "allow" | "not_applicable",
              "decision_reference": "file and section, or what the PR points at",
              "reason": "at most two sentences"
            },
            "documentation": {
              "verdict": "fine" | "findings",
              "summary": "one sentence",
              "findings": [
                {
                  "where": "path/to/file.md, section",
                  "what": "one sentence",
                  "next_action": "one change, doable now",
                  "basis": "verified" | "inferred"
                }
              ],
              "start_with": "the finding to do first, or null"
            }
          }
          ```
          PROMPT

          # The decision surfaces are configured on the job, so porting this
          # workflow is a one-line edit rather than a prompt edit. The heredoc
          # body arrives de-indented, so the placeholder sits at column 0 no
          # matter how the YAML above is indented.
          node -e '
            const fs = require("fs");
            const p = process.env.RUNNER_TEMP + "/prompt.txt";
            const surfaces = process.env.DECISION_SURFACES.split(",")
              .map((s) => "      - " + s.trim())
              .join("\n");
            const before = fs.readFileSync(p, "utf8");
            const after = before.replace("DECISION_SURFACES_PLACEHOLDER", surfaces);
            if (after === before) {
              console.error("decision surfaces were never substituted into the prompt");
              process.exit(1);
            }
            fs.writeFileSync(p, after);
          '

          # OpenCode titles each session on a "small model" it picks itself
          # unless told otherwise, and its pick is not ${MODEL}. This keeps
          # the whole run on the one model, with or without an opencode.json.
          export OPENCODE_CONFIG_CONTENT="{\"small_model\":\"${MODEL}\"}"

          # Fail open on a model or network failure: report, do not block.
          if ! opencode run \
            --model "${MODEL}" \
            -f "${RUNNER_TEMP}/brief.md" \
            --dangerously-skip-permissions \
            "$(cat "${RUNNER_TEMP}/prompt.txt")" > "${RUNNER_TEMP}/raw.txt" 2> "${RUNNER_TEMP}/opencode.log"
          then
            echo "opencode run failed; log tail:"
            tail -40 "${RUNNER_TEMP}/opencode.log"
            echo "reviewed=error" >> "$GITHUB_OUTPUT"
            exit 0
          fi

          echo "reviewed=ok" >> "$GITHUB_OUTPUT"
          echo "raw output size: $(wc -c < "${RUNNER_TEMP}/raw.txt") bytes"

      - name: Post the review and set the gate
        if: steps.gather.outputs.review == 'yes'
        env:
          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
          API_BASE: ${{ github.api_url }}/repos/${{ github.repository }}
          PR_NUMBER: ${{ github.event.pull_request.number }}
          NEW_DIRS: ${{ steps.gather.outputs.new_dirs }}
          REVIEWED: ${{ steps.review.outputs.reviewed }}
        run: |
          set -euo pipefail

          cat > "${RUNNER_TEMP}/report.mjs" <<'JS'
          import { readFileSync } from "node:fs";

          const TMP = process.env.RUNNER_TEMP;
          const dirs = (process.env.NEW_DIRS || "").split(" ").filter(Boolean);
          const list = dirs.map((d) => `\`${d}/\``).join(", ");

          let v = null;
          if (process.env.REVIEWED === "ok") {
            // Take the last fenced json block, since a chatty preamble is
            // likelier than a chatty postscript. A model sometimes answers with
            // bare JSON instead, so fall back rather than discard a good verdict.
            const raw = readFileSync(`${TMP}/raw.txt`, "utf8");
            const fenced = [...raw.matchAll(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/g)].map((m) => m[1]);
            const candidates = fenced.length
              ? fenced
              : [...raw.matchAll(/\{[\s\S]*"directories"[\s\S]*\}/g)].map((m) => m[0]);
            for (const candidate of candidates.reverse()) {
              try {
                v = JSON.parse(candidate);
                break;
              } catch {
                // Try the next candidate; an unparseable one is not fatal.
              }
            }
          }

          const parts = ["### Docs guard", ""];
          let block = false;

          // Question 1. The only thing here that can fail the check.
          const d = v?.directories;
          if (dirs.length === 0) {
            parts.push("**Directories.** None created, nothing to check.");
          } else if (!d || !["block", "allow", "not_applicable"].includes(d.verdict)) {
            parts.push(
              `**Directories.** This PR creates ${list}, but the review returned no usable verdict. The check is passing rather than blocking on a model or parse failure. Confirm by hand that these were agreed.`,
            );
          } else if (d.verdict === "allow") {
            parts.push(
              `**Directories.** ${list} allowed.`,
              "",
              `Authorised by: ${d.decision_reference || "(no reference given)"}`,
              d.reason ? "" : null,
              d.reason || null,
            );
          } else if (d.verdict === "block") {
            block = true;
            parts.push(
              `**Directories: blocked.** This PR creates ${list} with no decision behind it.`,
              "",
              d.reason || "",
              "",
              "Point the PR description at where this was agreed (a sync, an issue, a bead, a thread) and push again, or apply the `docs-approved` label to skip this check. No particular wording is required.",
            );
          } else {
            parts.push("**Directories.** Not applicable.");
          }

          // Question 2. Advisory in every case: deep quality is a person's call.
          const doc = v?.documentation;
          parts.push("", "---", "");
          if (!doc) {
            parts.push("**Documentation.** Not assessed on this run.");
          } else if (doc.verdict === "fine" || !doc.findings?.length) {
            parts.push(`**Documentation.** ${doc.summary || "No findings."}`);
          } else {
            parts.push(`**Documentation.** ${doc.summary || ""}`, "");
            parts.push("| where | what | next action | basis |", "| --- | --- | --- | --- |");
            const cell = (s) => String(s || "").replace(/\|/g, "\\|").replace(/\n/g, " ");
            for (const f of doc.findings.slice(0, 15)) {
              parts.push(`| ${cell(f.where)} | ${cell(f.what)} | ${cell(f.next_action)} | ${cell(f.basis)} |`);
            }
            if (doc.start_with) parts.push("", `Start with: ${doc.start_with}`);
            parts.push("", "None of this fails the check. It is a reading, not a measurement.");
          }

          // Filter null, not "": the empty strings are the blank lines that keep
          // this readable as markdown rather than one run-on paragraph.
          const body = parts.filter((p) => p !== null).join("\n");

          // A failure to comment must not decide the gate. Without this catch an
          // unreachable Forgejo would reject a PR the model had just allowed.
          try {
            const res = await fetch(`${process.env.API_BASE}/issues/${process.env.PR_NUMBER}/comments`, {
              method: "POST",
              headers: {
                Authorization: `Bearer ${process.env.GH_TOKEN}`,
                Accept: "application/vnd.github+json",
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ body }),
            });
            console.log("comment POST status:", res.status);
            if (!res.ok) console.error(await res.text());
          } catch (err) {
            console.error("could not post the comment:", err.message);
          }

          console.log(body);
          process.exit(block ? 1 : 0);
          JS

          node "${RUNNER_TEMP}/report.mjs"
```

## Step 3: Tune the three env values

These are the only things worth editing. Everything else is generic.

**`DECISION_SURFACES`** lists where your project records decisions. The model reads these files looking for a decision that authorizes a new directory. Add wherever your conventions actually live: an ADR folder, an RFC directory, a design-docs index.

**`EXPECTED_PARENTS`** lists parents whose whole purpose is to hold one directory per thing, such as `.claude/skills`. A new child there is the established convention, not a decision, so it is never flagged.

**`CODE_ROOTS`** lists the trees that hold code, `src` for this template. New directories inside them are feature work and never a documentation finding, however much prose they contain. Set this to wherever your source actually lives: a monorepo would use `packages`. Miss it and `src/content/blog/` full of MDX posts gets blocked as an undocumented docs directory, which is a common enough Next.js pattern to be worth getting right.

`EXPECTED_PARENTS` and `CODE_ROOTS` are the false-positive controls, and getting them wrong is the fastest way to get this check disabled. Find the right values empirically before you turn blocking on:

```bash
# What would the guard have flagged over the last few months?
git log --format='%H %ad' --date=short main | tail -1   # oldest commit
git diff --diff-filter=A --no-renames --name-only <old-sha> main | grep -E '\.(md|mdx|txt)$'
```

Any directory in that output that represents routine work rather than a decision belongs in `EXPECTED_PARENTS`. Measured against five months of this template's history, `.claude/skills` was sufficient, and the one directory flagged (`.claude/rules/`) was a genuine structural decision worth a conversation.

Note the distinction: `.claude/skills` is an expected parent because adding a skill is routine, while `.claude` itself is not, because adding a whole new subsystem under it is a real decision.

## Step 4: Run it advisory first

Do not add this to required status checks yet. Let it run on real PRs for a week and read what it says. You are looking for two things:

1. Does the directory verdict fire on anything you would not have flagged yourself?
2. Are the documentation findings worth reading, or noise?

When you are satisfied, make it blocking:

```bash
gh api repos/{owner}/{repo}/rulesets --method POST --input - <<'EOF'
{
  "name": "docs-guard",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["refs/heads/main"], "exclude": [] } },
  "rules": [
    {
      "type": "required_status_checks",
      "parameters": {
        "strict_required_status_checks_policy": false,
        "required_status_checks": [{ "context": "docs-guard" }]
      }
    }
  ]
}
EOF
```

## Getting past the gate

Three ways, depending on whether the directory is a one-off or a new standing convention.

**Point the PR description at the decision.** Any wording. A sync date, an issue number, a linked thread, a named approval. Specificity is the test, not phrasing.

**Record the convention first.** Add it to one of your `DECISION_SURFACES` and land that, then the directory PR passes on its own with the model citing it. This takes two PRs, and that is deliberate: the model is explicitly told that a file added by the same PR does not authorize that PR. Otherwise every PR authorizes itself by including a README saying the folder is a good idea, which is exactly the failure this check exists to stop.

**Add the parent to `EXPECTED_PARENTS`** if it will keep gaining children, so it is never asked about again.

The `docs-approved` label skips the check entirely, model included.

## Testing it

```bash
git checkout -b test/docs-guard
mkdir -p docs/scratch && echo "# Notes" > docs/scratch/note.md
git add docs/scratch && git commit -m "test: trip the docs guard" && git push -u origin HEAD
gh pr create --title "Test the docs guard" --body "No decision referenced."
```

Expect a failed check and a comment explaining why. Then edit the description to reference a real decision and push again; expect it to pass. Delete the branch afterwards.

## Cost

The model runs only when a PR changes prose or creates a directory. A code-only PR short-circuits before the model is installed.

At `gemini-3.6-flash` prices ($0.75 in / $3.75 out per million tokens), a typical docs PR brief is a few thousand tokens and costs well under a cent. A large one (six generated reports, roughly 78KB of diff) costs a few cents. The `MAX_DIFF_BYTES` cap keeps a runaway PR bounded.

## Failure behavior

It fails open in every direction except a confident block. An unreachable model, an unparseable verdict, or a failed comment POST all pass with an explanatory note. A gate that blocks on its own infrastructure gets disabled within a month, so the only thing that fails your PR is the model actually saying "no decision authorizes this directory".

## Gotchas

These are real bugs found while building this, preserved so you do not repeat them.

- **YAML block scalars de-indent heredoc bodies.** A `run: |` block strips the common indentation, so a line written with ten leading spaces arrives at column 0. String substitution into the prompt must account for this. The workflow hard-fails if the substitution does not happen, because the silent version shipped the literal string `DECISION_SURFACES_PLACEHOLDER` to the model and nothing looked wrong.

- **Filter `null`, not `""`, when building markdown.** Using `.filter(l => l !== "")` to drop conditional entries also removes intentional blank lines, and the comment renders as one run-on paragraph.

- **A failed comment POST must not decide the gate.** Without a try/catch around the `fetch`, an unhandled rejection exits non-zero and fails a PR the model just approved.

- **OpenCode calls a second model unless you name it.** Each session is titled on a "small model". With none configured, OpenCode 1.17 picks `anthropic/claude-haiku-4.5` on OpenRouter and 1.19 picks `google/gemini-nano-banana-2.1`, an image model. The `OPENCODE_CONFIG_CONTENT` export before `opencode run` sets `small_model` to `MODEL`, so one slug covers the whole run.

- **Rename detection hides reorganizations.** `--no-renames` is deliberate: without it, moving existing docs into a new tree registers as renames rather than additions and slips past the check entirely.

- **Attribute added files to the shallowest new ancestor.** `docs/audits/2026-07-25/README.md` should report `docs/audits`, the directory someone actually invented, not the dated leaf underneath it.

- **"Everything in it is prose" is not the same as "it is documentation".** A directory of MDX blog posts under `src/content/` passes that test and is plainly feature work. `CODE_ROOTS` is what separates them, and an early version of this check shipped without it because the intent was written in a comment rather than in the predicate. A second reviewer caught it.

- **Keep `edited` in the trigger types.** The PR description is an input to the verdict, because that is where a decision gets referenced. Without `edited`, someone who is blocked, adds the reference, and waits sits on a red check forever, since nothing re-runs until the next push. This was found by running the test procedure above, which is a reasonable argument for running it.

## Appendix A: Forgejo and Gitea

Forgejo Actions runs this workflow as-is apart from the API. Three changes:

```yaml
# In the "Post the review and set the gate" step env:
FORGE_TOKEN: ${{ github.token }}
API_BASE: ${{ github.server_url }}/api/v1/repos/${{ github.repository }}
```

```js
// In the fetch headers, replace the Bearer/Accept pair with:
Authorization: `token ${process.env.FORGE_TOKEN}`,
```

Forgejo reads workflows from `.github/workflows/` as well, so the file path does not change. Note that `pull_request` workflows run from the PR head branch, which means the guard evaluates its own introducing PR.

## Appendix B: Choosing the model

Any model with tool support on OpenRouter works. The job is small (a prepared brief, a citation task, a structured verdict), so capability matters less than instruction-following and reliable JSON.

| Model | $/M in-out | Notes |
|---|---|---|
| `google/gemini-3.6-flash` | 0.75 / 3.75 | Default here, and the model this workflow was built on. 1M context. |
| `google/gemini-3.5-flash-lite` | 0.30 / 2.50 | Cheaper, fine if the quality read is not the point |
| `google/gemini-2.5-flash-lite` | 0.10 / 0.40 | Cheapest Gemini with tools. Adequate for the directory check alone. |
| `openai/gpt-oss-120b` | 0.15 / 0.60 | Open-weight and cheap |
| `anthropic/claude-haiku-5.5` | 0.10 / 0.50 | Anthropic's small model, 1M context |

Change the `MODEL` env value; the format is `openrouter/<provider>/<model>`.

Prices move. Check the live catalog before committing to one:

```bash
curl -sS https://openrouter.ai/api/v1/models \
  | jq -r '.data[] | select(.id|startswith("google/gemini")) | [.id, .pricing.prompt, .pricing.completion] | @tsv'
```

## Appendix C: Why the quality check never blocks

Documentation has two kinds of quality, and they behave differently.

**Functional quality** is accuracy, completeness, and consistency. It is measured against the world the documentation describes, failures are obvious to a reader, and a model can assert them with a citation.

**Deep quality** is flow, fit, and whether the thing feels good to use. It is judged subjectively against human experience. There is no measurement to take.

A confident number on a subjective property is the most damaging output this check could produce, because it stops a person from making the judgment themselves. So the model is instructed to describe what a reader would run into, mark each finding `verified` or `inferred`, and hand the call over. It is also told to say plainly when the documentation is fine, since manufactured findings train people to discount the next review.

The quality assessment routes changed prose against the four [Diátaxis](https://diataxis.fr) types, because mixing them in one document is the most common reason documentation is correct and still unusable:

| Type | Serves | Answers |
|---|---|---|
| Tutorial | Learning, by doing | *Can you teach me to...?* |
| How-to guide | A goal, at work | *How do I...?* |
| Reference | Information, at work | *What is...?* |
| Explanation | Understanding, at study | *Why...?* |

Where a section disagrees with the document containing it, that is the finding.
