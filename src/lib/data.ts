import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import {
  changes,
  comments,
  evidence,
  type Project,
  projects,
  releases,
  signoffs,
  sources,
} from "@/db/schema";
import type { Decision } from "./walkthrough";

export async function projectBySlug(
  slug: string,
): Promise<Project | undefined> {
  const [p] = await getDb()
    .select()
    .from(projects)
    .where(eq(projects.slug, slug));
  return p;
}

/** The release a project's current rule describes, if it has been gathered. */
export async function currentReleaseOf(project: Project) {
  const db = getDb();
  const rows = await db
    .select()
    .from(releases)
    .where(eq(releases.projectId, project.id))
    .orderBy(desc(releases.createdAt));
  return (
    rows.find(
      (r) => JSON.stringify(r.rule) === JSON.stringify(project.releaseRule),
    ) ?? rows[0]
  );
}

export async function publishedReleasesOf(projectId: number) {
  return getDb()
    .select()
    .from(releases)
    .where(
      and(eq(releases.projectId, projectId), eq(releases.status, "published")),
    )
    .orderBy(desc(releases.publishedAt));
}

export async function releaseById(id: number) {
  const [r] = await getDb().select().from(releases).where(eq(releases.id, id));
  return r;
}

export async function releaseChanges(releaseId: number) {
  return getDb()
    .select()
    .from(changes)
    .where(eq(changes.releaseId, releaseId))
    .orderBy(asc(changes.position));
}

export async function releaseSources(releaseId: number) {
  return getDb()
    .select()
    .from(sources)
    .where(eq(sources.releaseId, releaseId))
    .orderBy(asc(sources.id));
}

export async function evidenceFor(changeIds: number[]) {
  if (!changeIds.length) return [];
  return getDb()
    .select()
    .from(evidence)
    .where(inArray(evidence.changeId, changeIds))
    .orderBy(asc(evidence.position), asc(evidence.id));
}

export async function commentsFor(changeIds: number[]) {
  if (!changeIds.length) return [];
  return getDb()
    .select()
    .from(comments)
    .where(inArray(comments.changeId, changeIds))
    .orderBy(asc(comments.createdAt));
}

/** The latest client decision per change. */
export async function decisionsFor(
  changeIds: number[],
): Promise<Map<number, Decision>> {
  if (!changeIds.length) return new Map();
  const rows = await getDb()
    .select()
    .from(signoffs)
    .where(inArray(signoffs.changeId, changeIds))
    .orderBy(asc(signoffs.createdAt));
  return new Map(rows.map((r) => [r.changeId, r.decision]));
}

export async function signoffsFor(changeIds: number[]) {
  if (!changeIds.length) return [];
  return getDb()
    .select()
    .from(signoffs)
    .where(inArray(signoffs.changeId, changeIds))
    .orderBy(asc(signoffs.createdAt));
}
