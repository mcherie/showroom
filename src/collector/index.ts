import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import {
  changes,
  type Project,
  projects,
  type ReleaseRule,
  releases,
  sources,
} from "@/db/schema";
import { capture } from "@/evidence/capture";
import { prScreenshots } from "@/evidence/pr-screenshots";
import { summaries } from "@/evidence/summaries";
import { decrypt } from "@/lib/crypto";
import { notesAdapter } from "@/notes/adapter";
import { sortByKind } from "@/sorting/adapter";
import { checks } from "./adapters/checks";
import { commits } from "./adapters/commits";
import { deploys } from "./adapters/deploys";
import { files } from "./adapters/files";
import { flags } from "./adapters/flags";
import { labels } from "./adapters/labels";
import { linkedIssues } from "./adapters/linked-issues";
import { pullRequests } from "./adapters/pull-requests";
import { GitHub, type GitHubOptions } from "./github";
import type { Adapter, GatherContext, SourceResult } from "./types";

/** Every source, in the order it runs. Later steps add enrich adapters here. */
export const ADAPTERS: Adapter[] = [
  pullRequests,
  commits,
  files,
  labels,
  linkedIssues,
  checks,
  deploys,
  flags,
  sortByKind,
  prScreenshots,
  capture,
  summaries,
  notesAdapter(),
];

export type GatherOptions = {
  github?: GitHubOptions;
  adapters?: Adapter[];
  log?: (msg: string) => void;
};

export type GatherReport = {
  releaseId: number;
  total: number;
  added: number;
  updated: number;
  sources: SourceResult[];
  github: GitHub["stats"];
};

export function releaseName(rule: ReleaseRule): string {
  if (rule.kind === "tags") return `${rule.fromTag} → ${rule.toTag}`;
  if (rule.kind === "milestone") return `Milestone ${rule.milestone}`;
  const fmt = (s: string) =>
    new Date(`${s}T12:00:00Z`).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    });
  return `${fmt(rule.from)} – ${fmt(rule.to)}, ${rule.to.slice(0, 4)}`;
}

/** The token to read a project's repo: its own sealed token, else GITHUB_TOKEN. */
export function tokenFor(project: Project): string | undefined {
  if (project.githubTokenEncrypted)
    return decrypt(project.githubTokenEncrypted);
  return process.env.GITHUB_TOKEN || undefined;
}

/** The release a project's current rule describes; created on first gathering. */
export async function currentRelease(db: Db, project: Project) {
  const rule = project.releaseRule;
  const [found] = await db
    .select()
    .from(releases)
    .where(
      and(
        eq(releases.projectId, project.id),
        sql`${releases.rule} = ${JSON.stringify(rule)}::jsonb`,
      ),
    );
  if (found) return found;
  const [created] = await db
    .insert(releases)
    .values({ projectId: project.id, name: releaseName(rule), rule })
    .returning();
  if (!created) throw new Error("could not create release");
  return created;
}

/**
 * Gather a project's current release from GitHub. Idempotent: changes are keyed
 * by PR number or commit SHA, so a re-run updates rows and never duplicates
 * them, and never overwrites what a person corrected.
 */
export async function gather(
  db: Db,
  projectId: number,
  opts: GatherOptions = {},
): Promise<GatherReport> {
  const [project] = await db
    .select()
    .from(projects)
    .where(eq(projects.id, projectId));
  if (!project) throw new Error(`no project ${projectId}`);
  const [owner, repo] = project.repo.split("/");
  if (!owner || !repo)
    throw new Error(`repo must be owner/name, got ${project.repo}`);
  const release = await currentRelease(db, project);
  const gh = new GitHub({ db, token: tokenFor(project), ...opts.github });
  const log = opts.log ?? (() => undefined);
  const ctx: GatherContext = {
    db,
    gh,
    project,
    release,
    owner,
    repo,
    rule: project.releaseRule,
    drafts: new Map(),
    saved: new Map(),
    log,
  };
  const adapters = opts.adapters ?? ADAPTERS;
  const results: SourceResult[] = [];

  const runOne = async (a: Adapter) => {
    log(`source ${a.name}…`);
    try {
      results.push(await a.run(ctx));
    } catch (e) {
      const why = e instanceof Error ? e.message : String(e);
      results.push({
        adapter: a.name,
        status: "failed",
        found: 0,
        summary: `Failed: ${why}`,
        gaps: [
          {
            what: `${a.label} not gathered`,
            why,
            fix: "Run the gathering again; the other sources are kept",
          },
        ],
      });
      if (a.name === "pull-requests") throw e;
    }
  };

  for (const a of adapters.filter((x) => x.phase === "collect"))
    await runOne(a);

  // Save drafts
  const existing = await db
    .select({ key: changes.sourceKey })
    .from(changes)
    .where(eq(changes.releaseId, release.id));
  const before = new Set(existing.map((r) => r.key));
  let position = 0;
  for (const d of ctx.drafts.values()) {
    const values = {
      releaseId: release.id,
      sourceKey: d.sourceKey,
      origin: d.origin,
      number: d.number ?? null,
      sha: d.sha ?? null,
      title: d.title,
      body: d.body,
      author: d.author ?? null,
      url: d.url,
      mergedAt: d.mergedAt ?? null,
      labels: d.labels,
      files: d.files.map(({ patch: _patch, ...f }) => f),
      linkedIssues: d.linkedIssues,
      checks: d.checks,
      meta: d.meta,
      updatedAt: new Date(),
    };
    const [row] = await db
      .insert(changes)
      .values({ ...values, position: position++ })
      .onConflictDoUpdate({
        target: [changes.releaseId, changes.sourceKey],
        set: values,
      })
      .returning();
    if (row) ctx.saved.set(d.sourceKey, row);
  }

  for (const a of adapters.filter((x) => x.phase === "enrich")) await runOne(a);

  // Record what each source found
  for (const r of results) {
    const values = {
      releaseId: release.id,
      adapter: r.adapter,
      status: r.status,
      found: r.found,
      summary: r.summary,
      gaps: r.gaps,
      details: r.details ?? null,
      ranAt: new Date(),
    };
    await db
      .insert(sources)
      .values(values)
      .onConflictDoUpdate({
        target: [sources.releaseId, sources.adapter],
        set: values,
      });
  }
  await db
    .update(releases)
    .set({ gatheredAt: new Date() })
    .where(eq(releases.id, release.id));

  const keys = [...ctx.drafts.keys()];
  const added = keys.filter((k) => !before.has(k)).length;
  return {
    releaseId: release.id,
    total: keys.length,
    added,
    updated: keys.length - added,
    sources: results,
    github: gh.stats,
  };
}
