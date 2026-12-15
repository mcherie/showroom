import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { projects } from "@/db/schema";
import { encrypt } from "@/lib/crypto";

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");

export const releaseRuleSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("dates"), from: dateStr, to: dateStr }),
  z.object({
    kind: z.literal("tags"),
    fromTag: z.string().min(1),
    toTag: z.string().min(1),
  }),
  z.object({ kind: z.literal("milestone"), milestone: z.string().min(1) }),
]);

/** A recipe can only name secrets meant for captures, so it cannot send any other one to a site. */
const secretName = (ending: RegExp, hint: string) =>
  z
    .string()
    .regex(/^[A-Z][A-Z0-9_]*$/, "use the variable's name, not its value")
    .regex(ending, hint);

export const captureRecipeSchema = z.strictObject({
  baseUrl: z.string().url().optional(),
  beforeUrl: z.string().url().optional(),
  previews: z
    .strictObject({
      environment: z
        .string()
        .regex(/preview/i, "only preview environments may be opened"),
      bypassEnv: secretName(/BYPASS$/, "must end in BYPASS").optional(),
    })
    .optional(),
  pages: z
    .array(
      z.strictObject({
        path: z.string().startsWith("/"),
        files: z.array(z.string()).optional(),
        name: z.string().optional(),
        as: z.string().email().optional(),
        via: z.string().startsWith("/").optional(),
        scrollTo: z.string().optional(),
        widths: z.array(z.number().int().min(320).max(1920)).optional(),
      }),
    )
    .optional(),
  signIn: z
    .strictObject({
      path: z.string().startsWith("/"),
      email: z.string().email(),
      passwordEnv: secretName(/PASSWORD$/, "must end in PASSWORD").optional(),
      testLogins: z
        .strictObject({
          path: z.string().startsWith("/"),
          passwordEnv: secretName(/PASSWORD$/, "must end in PASSWORD"),
        })
        .optional(),
      emailField: z.string().optional(),
      passwordField: z.string().optional(),
      submit: z.string().optional(),
    })
    .optional(),
  readOnlyPosts: z.array(z.string().startsWith("/")).optional(),
  readOnlyActions: z.array(z.string().regex(/^\w+$/)).optional(),
  emptyTexts: z.array(z.string().min(3)).optional(),
  notes: z.string().optional(),
});

export const projectInputSchema = z.object({
  name: z.string().min(1).optional(),
  repo: z
    .string()
    .trim()
    .transform((s) =>
      s
        .replace(/^https?:\/\/github\.com\//, "")
        .replace(/\.git$/, "")
        .replace(/\/$/, ""),
    )
    .pipe(z.string().regex(/^[\w.-]+\/[\w.-]+$/, "use owner/name")),
  releaseRule: releaseRuleSchema,
  tryItUrl: z
    .string()
    .url()
    .optional()
    .or(z.literal("").transform(() => undefined)),
  githubToken: z.string().optional(),
  captureRecipe: captureRecipeSchema.optional(),
});
export type ProjectInput = z.input<typeof projectInputSchema>;

export function slugFor(repo: string): string {
  return repo
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Create a project, or update the one for the same repo. */
export async function upsertProject(db: Db, input: ProjectInput) {
  const p = projectInputSchema.parse(input);
  const slug = slugFor(p.repo);
  const values = {
    slug,
    name: p.name ?? p.repo.split("/")[1] ?? p.repo,
    repo: p.repo,
    releaseRule: p.releaseRule,
    tryItUrl: p.tryItUrl ?? null,
    ...(p.captureRecipe ? { captureRecipe: p.captureRecipe } : {}),
    updatedAt: new Date(),
    ...(p.githubToken ? { githubTokenEncrypted: encrypt(p.githubToken) } : {}),
  };
  const [row] = await db
    .insert(projects)
    .values(values)
    .onConflictDoUpdate({ target: projects.slug, set: values })
    .returning();
  if (!row) throw new Error("could not save project");
  return row;
}

export async function projectBySlug(db: Db, slug: string) {
  const [row] = await db.select().from(projects).where(eq(projects.slug, slug));
  return row;
}
