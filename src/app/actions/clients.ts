"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { members } from "@/db/schema";
import { requireTeam } from "@/lib/auth";
import { type Invite, inviteClient } from "@/lib/auth/invite";
import { projectBySlug } from "@/lib/data";
import { type ActionResult, withActionHandler } from "./shared/utils";

const inviteSchema = z.object({
  slug: z.string(),
  email: z.string().trim().toLowerCase().email("Enter an email address"),
  name: z.string().trim().max(120).optional(),
  newLink: z.boolean().optional(),
});

/** Give a client access to one project, and make the one-time link the team sends them. */
export async function invite(
  input: z.input<typeof inviteSchema>,
): Promise<ActionResult<Invite & { email: string }>> {
  const viewer = await requireTeam();
  return withActionHandler(async () => {
    const { slug, ...person } = inviteSchema.parse(input);
    const project = await projectBySlug(slug);
    if (!project) throw new Error("No such project");
    // Authentik first: a refused invite (a team member, no token) leaves no half-made access.
    const made = await inviteClient(person);
    await getDb()
      .insert(members)
      .values({ projectId: project.id, email: person.email, role: "client" })
      .onConflictDoNothing();
    revalidatePath("/projects");
    return { ...made, email: person.email };
  }, viewer.email);
}

/** Take a client's access to one project away. Their account and past sign-offs stay. */
export async function removeClient(
  slug: string,
  email: string,
): Promise<ActionResult<null>> {
  const viewer = await requireTeam();
  return withActionHandler(async () => {
    const project = await projectBySlug(slug);
    if (!project) throw new Error("No such project");
    await getDb()
      .delete(members)
      .where(
        and(
          eq(members.projectId, project.id),
          eq(members.email, email),
          eq(members.role, "client"),
        ),
      );
    revalidatePath("/projects");
    return null;
  }, viewer.email);
}
