"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import {
  type ProjectInput,
  projectBySlug,
  projectInputSchema,
  slugFor,
  upsertProject,
} from "@/collector/projects";
import { getDb } from "@/db";
import { members } from "@/db/schema";
import { requireTeam } from "@/lib/auth";
import { type ActionResult, withActionHandler } from "./shared/utils";

/** Add a repo, or change the repo, release rule or try-it address of one. */
export async function saveProject(
  input: ProjectInput & { clientEmails?: string; fullRecipe?: boolean },
): Promise<ActionResult<{ slug: string }>> {
  const viewer = await requireTeam();
  return withActionHandler(async () => {
    const db = getDb();
    const { clientEmails, fullRecipe, ...rest } = input;
    if (rest.captureRecipe && !fullRecipe) {
      // The short form edits only the address and pages; keep the rest of a saved recipe (sign-in, notes).
      const saved = await projectBySlug(
        db,
        slugFor(projectInputSchema.shape.repo.parse(rest.repo)),
      );
      rest.captureRecipe = { ...saved?.captureRecipe, ...rest.captureRecipe };
    }
    const project = await upsertProject(db, rest);
    const emails = (clientEmails ?? "")
      .split(/[\s,;]+/)
      .map((e) => e.trim().toLowerCase())
      .filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e));
    if (clientEmails !== undefined) {
      await db
        .delete(members)
        .where(
          and(eq(members.projectId, project.id), eq(members.role, "client")),
        );
      for (const email of emails) {
        await db
          .insert(members)
          .values({ projectId: project.id, email, role: "client" })
          .onConflictDoNothing();
      }
    }
    revalidatePath("/", "layout");
    return { slug: project.slug };
  }, viewer.email);
}
