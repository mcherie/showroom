"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { changes, comments, evidence, releases, signoffs } from "@/db/schema";
import { canSeeProject, requireViewer } from "@/lib/auth";
import { type ActionResult, withActionHandler } from "./shared/utils";

/** The changes must be in one published release the viewer may see. */
async function guard(changeIds: number[]) {
  const viewer = await requireViewer();
  const db = getDb();
  const rows = await db
    .select({ c: changes, r: releases })
    .from(changes)
    .innerJoin(releases, eq(changes.releaseId, releases.id))
    .where(inArray(changes.id, changeIds));
  if (rows.length !== changeIds.length || !rows.length)
    throw new Error("No such change");
  const release = rows[0]?.r;
  if (!release || rows.some((x) => x.r.id !== release.id))
    throw new Error("Changes span releases");
  if (!(await canSeeProject(viewer, release.projectId)))
    throw new Error("Not allowed");
  if (viewer.role === "client" && release.status !== "published")
    throw new Error("Not published");
  return { viewer, release };
}

/** Approve a step, or say it needs changes. A step may hold several changes (Behind the scenes). */
export async function decide(
  changeIds: number[],
  decision: "approved" | "changes-requested",
): Promise<ActionResult<null>> {
  return withActionHandler(async () => {
    const { viewer, release } = await guard(changeIds);
    const db = getDb();
    for (const changeId of changeIds) {
      await db
        .insert(signoffs)
        .values({
          changeId,
          author: viewer.email,
          authorName: viewer.name,
          decision,
        })
        .onConflictDoUpdate({
          target: [signoffs.changeId, signoffs.author],
          set: { decision, authorName: viewer.name, createdAt: new Date() },
        });
    }
    revalidatePath(`/r/${release.id}`, "layout");
    revalidatePath("/p", "layout");
    return null;
  });
}

const commentSchema = z.object({
  changeId: z.number().int(),
  body: z.string().trim().min(1, "Write a comment").max(4000),
  evidenceId: z.number().int().nullable().optional(),
  pinX: z.number().min(0).max(1).nullable().optional(),
  pinY: z.number().min(0).max(1).nullable().optional(),
});

/** Comment on a change, optionally pinned to a spot on one of its screenshots. */
export async function addComment(
  input: z.input<typeof commentSchema>,
): Promise<ActionResult<{ id: number }>> {
  return withActionHandler(async () => {
    const c = commentSchema.parse(input);
    const { viewer, release } = await guard([c.changeId]);
    const db = getDb();
    if (c.evidenceId) {
      const [e] = await db
        .select()
        .from(evidence)
        .where(
          and(eq(evidence.id, c.evidenceId), eq(evidence.changeId, c.changeId)),
        );
      if (!e) throw new Error("That screenshot is not part of this change");
    }
    const pinned = c.evidenceId && c.pinX != null && c.pinY != null;
    const [row] = await db
      .insert(comments)
      .values({
        changeId: c.changeId,
        evidenceId: pinned ? c.evidenceId : null,
        pinX: pinned ? c.pinX : null,
        pinY: pinned ? c.pinY : null,
        author: viewer.email,
        authorName: viewer.name,
        body: c.body,
      })
      .returning({ id: comments.id });
    revalidatePath(`/r/${release.id}`, "layout");
    revalidatePath("/p", "layout");
    return { id: row?.id ?? 0 };
  });
}
