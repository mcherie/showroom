"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { CHANGE_KINDS, type ChangeKind, changes, releases } from "@/db/schema";
import { requireTeam } from "@/lib/auth";
import { type ActionResult, withActionHandler } from "./shared/utils";

async function changeAndRelease(changeId: number) {
  const db = getDb();
  const [c] = await db.select().from(changes).where(eq(changes.id, changeId));
  if (!c) throw new Error("No such change");
  return c;
}

/** A person fixes a change: note, kind, hidden, or merged into another change. Gathering keeps these. */
export async function correctChange(
  changeId: number,
  patch: {
    note?: string;
    kind?: ChangeKind;
    hidden?: boolean;
    mergedIntoId?: number | null;
  },
): Promise<ActionResult<null>> {
  const viewer = await requireTeam();
  return withActionHandler(async () => {
    const c = await changeAndRelease(changeId);
    const set: Partial<typeof changes.$inferInsert> = { updatedAt: new Date() };
    if (patch.note !== undefined) {
      const note = patch.note.trim();
      if (!note) throw new Error("A note cannot be empty");
      set.note = note;
      set.noteSource = "person";
      set.noteEdited = true;
    }
    if (patch.kind !== undefined) {
      if (!CHANGE_KINDS.includes(patch.kind)) throw new Error("Unknown kind");
      set.kind = patch.kind;
      set.kinds = [patch.kind, ...c.kinds.filter((k) => k !== patch.kind)];
      set.kindEdited = true;
      set.kindReason = `set by ${viewer.name}`;
    }
    if (patch.hidden !== undefined) set.hidden = patch.hidden;
    if (patch.mergedIntoId !== undefined) {
      if (patch.mergedIntoId === changeId)
        throw new Error("A change cannot merge into itself");
      if (patch.mergedIntoId !== null) {
        const target = await changeAndRelease(patch.mergedIntoId);
        if (target.releaseId !== c.releaseId)
          throw new Error("Merge only within one release");
        if (target.mergedIntoId)
          throw new Error("That change is itself merged into another");
      }
      set.mergedIntoId = patch.mergedIntoId;
    }
    await getDb().update(changes).set(set).where(eq(changes.id, changeId));
    revalidatePath("/p", "layout");
    return null;
  }, viewer.email);
}

/** Publish a release's walkthrough to the project's client (or take it back). */
export async function setPublished(
  releaseId: number,
  published: boolean,
): Promise<ActionResult<null>> {
  const viewer = await requireTeam();
  return withActionHandler(async () => {
    await getDb()
      .update(releases)
      .set({
        status: published ? "published" : "draft",
        publishedAt: published ? new Date() : null,
      })
      .where(eq(releases.id, releaseId));
    revalidatePath("/", "layout");
    return null;
  }, viewer.email);
}
