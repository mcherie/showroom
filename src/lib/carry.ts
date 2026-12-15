import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { projectInputSchema, releaseRuleSchema } from "@/collector/projects";
import type { Db } from "@/db";
import { changes, evidence, projects, releases } from "@/db/schema";
import { saveEvidence } from "@/evidence/save";
import { mayReplaceNote } from "@/notes/rank";
import { noteProblem } from "@/notes/validate";
import type { Storage } from "@/storage";

/**
 * Carry what only the build machine can make (notes by `claude -p`, Showroom's own screenshots)
 * from one Showroom to another. Changes are matched by release rule and source key (`pr:123`), so
 * row ids may differ. The export never holds a person's note, and the import never replaces one.
 */
export const bundleSchema = z.object({
  version: z.literal(1),
  slug: z.string(),
  rule: releaseRuleSchema,
  recipe: projectInputSchema.shape.captureRecipe,
  changes: z.array(
    z.object({
      sourceKey: z.string(),
      note: z
        .object({
          text: z.string(),
          source: z.enum(["model", "claude-cli"]),
        })
        .optional(),
      shots: z.array(
        z.object({
          key: z.string().startsWith("capture:"),
          label: z.string(),
          storageKey: z.string(),
          url: z.string().nullable(),
          phase: z.enum(["before", "after"]).nullable(),
          width: z.number().nullable(),
          height: z.number().nullable(),
          position: z.number(),
        }),
      ),
      /** Why this change has no screenshot, when it has none. */
      missing: z.string().optional(),
    }),
  ),
});
export type Bundle = z.infer<typeof bundleSchema>;

const MISSING_KEY = "derived:missing:screenshot";

/** Only Showroom's own captures of this project may be carried. */
export function isCaptureKey(slug: string, key: string): boolean {
  return (
    key.startsWith(`projects/${slug}/`) &&
    !key.includes("..") &&
    /^capture-[\w.-]+\.png$/.test(key.split("/").pop() ?? "")
  );
}

async function releaseFor(db: Db, slug: string, rule: object) {
  const [row] = await db
    .select({ release: releases, project: projects })
    .from(releases)
    .innerJoin(projects, eq(releases.projectId, projects.id))
    .where(
      and(
        eq(projects.slug, slug),
        sql`${releases.rule} = ${JSON.stringify(rule)}::jsonb`,
      ),
    );
  return row;
}

export async function exportBundle(
  db: Db,
  slug: string,
): Promise<Bundle | undefined> {
  const [project] = await db
    .select()
    .from(projects)
    .where(eq(projects.slug, slug));
  if (!project) return undefined;
  const found = await releaseFor(db, slug, project.releaseRule);
  if (!found) return undefined;
  const rows = await db
    .select()
    .from(changes)
    .where(eq(changes.releaseId, found.release.id))
    .orderBy(asc(changes.position));
  const out: Bundle["changes"] = [];
  for (const c of rows) {
    const ev = await db
      .select()
      .from(evidence)
      .where(eq(evidence.changeId, c.id))
      .orderBy(asc(evidence.position));
    out.push({
      sourceKey: c.sourceKey,
      ...(c.note &&
      !c.noteEdited &&
      (c.noteSource === "claude-cli" || c.noteSource === "model")
        ? { note: { text: c.note, source: c.noteSource } }
        : {}),
      shots: ev.flatMap((e) =>
        e.type === "screenshot" && e.origin === "capture" && e.storageKey
          ? [
              {
                key: e.key,
                label: e.label,
                storageKey: e.storageKey,
                url: e.url,
                phase: e.phase,
                width: e.width,
                height: e.height,
                position: e.position,
              },
            ]
          : [],
      ),
      missing: ev.find((e) => e.key === MISSING_KEY)?.text ?? undefined,
    });
  }
  return {
    version: 1,
    slug,
    rule: project.releaseRule,
    recipe: project.captureRecipe ?? undefined,
    changes: out,
  };
}

export type ImportReport = {
  notes: number;
  keptPerson: number;
  keptSameOrBetter: number;
  shots: number;
  /** Screenshots named in the bundle whose file was not uploaded first. */
  filesMissing: string[];
  unknownChanges: string[];
};

export async function importBundle(
  db: Db,
  storage: Storage,
  bundle: Bundle,
): Promise<ImportReport> {
  const found = await releaseFor(db, bundle.slug, bundle.rule);
  if (!found)
    throw new Error(
      "That release is not gathered here; run the gathering first",
    );
  const report: ImportReport = {
    notes: 0,
    keptPerson: 0,
    keptSameOrBetter: 0,
    shots: 0,
    filesMissing: [],
    unknownChanges: [],
  };
  if (bundle.recipe)
    await db
      .update(projects)
      .set({ captureRecipe: bundle.recipe, updatedAt: new Date() })
      .where(eq(projects.id, found.project.id));
  for (const c of bundle.changes) {
    const [row] = await db
      .select()
      .from(changes)
      .where(
        and(
          eq(changes.releaseId, found.release.id),
          eq(changes.sourceKey, c.sourceKey),
        ),
      );
    if (!row) {
      report.unknownChanges.push(c.sourceKey);
      continue;
    }
    if (c.note && !noteProblem(c.note.text)) {
      if (mayReplaceNote(row, c.note.source)) {
        // The condition is repeated in the update, so an edit made meanwhile still wins.
        await db
          .update(changes)
          .set({ note: c.note.text, noteSource: c.note.source })
          .where(and(eq(changes.id, row.id), eq(changes.noteEdited, false)));
        report.notes++;
      } else if (row.noteEdited || row.noteSource === "person")
        report.keptPerson++;
      else report.keptSameOrBetter++;
    }
    const items = [];
    for (const s of c.shots) {
      if (
        !isCaptureKey(bundle.slug, s.storageKey) ||
        !(await storage.exists(s.storageKey))
      ) {
        report.filesMissing.push(s.storageKey);
        continue;
      }
      items.push({
        ...s,
        type: "screenshot" as const,
        origin: "capture" as const,
      });
    }
    if (items.length) {
      await saveEvidence(db, row.id, "capture:", items);
      await db
        .delete(evidence)
        .where(
          and(eq(evidence.changeId, row.id), eq(evidence.key, MISSING_KEY)),
        );
      report.shots += items.length;
    } else if (c.missing) {
      await db
        .update(evidence)
        .set({ text: c.missing })
        .where(
          and(eq(evidence.changeId, row.id), eq(evidence.key, MISSING_KEY)),
        );
    }
  }
  return report;
}
