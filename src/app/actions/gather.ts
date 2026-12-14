"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { gather } from "@/collector";
import { releaseRuleSchema } from "@/collector/projects";
import { getDb } from "@/db";
import { projects, type ReleaseRule } from "@/db/schema";
import { requireTeam } from "@/lib/auth";
import { projectBySlug } from "@/lib/data";
import { type ActionResult, withActionHandler } from "./shared/utils";

/** Run the gathering for a project's current release. Idempotent. */
export async function runGathering(
  slug: string,
): Promise<ActionResult<{ total: number; added: number; seconds: number }>> {
  const viewer = await requireTeam();
  return withActionHandler(async () => {
    const project = await projectBySlug(slug);
    if (!project) throw new Error("No such project");
    const t0 = Date.now();
    const report = await gather(getDb(), project.id);
    revalidatePath(`/p/${slug}`, "layout");
    return {
      total: report.total,
      added: report.added,
      seconds: Math.round((Date.now() - t0) / 1000),
    };
  }, viewer.email);
}

/** Change how the project's release is cut (the Gather screen's rule form). */
export async function setReleaseRule(
  slug: string,
  rule: ReleaseRule,
): Promise<ActionResult<null>> {
  const viewer = await requireTeam();
  return withActionHandler(async () => {
    const parsed = releaseRuleSchema.parse(rule);
    const project = await projectBySlug(slug);
    if (!project) throw new Error("No such project");
    await getDb()
      .update(projects)
      .set({ releaseRule: parsed, updatedAt: new Date() })
      .where(eq(projects.id, project.id));
    revalidatePath(`/p/${slug}`, "layout");
    return null;
  }, viewer.email);
}
