import { eq } from "drizzle-orm";
import { mapLimit } from "@/collector/github";
import type { Adapter } from "@/collector/types";
import { changes } from "@/db/schema";
import {
  bifrost,
  claudeCli,
  type NoteProvider,
  type NoteRequest,
} from "./providers";
import { templateNote } from "./template";
import { noteProblem } from "./validate";

const RANK = { template: 0, "claude-cli": 1, model: 2, person: 3 } as const;
const BATCH = 8;

/**
 * What-shipped notes. Provider chain: a model through Bifrost if a key is set, else
 * `claude -p` on this machine, else a template from the PR title and description.
 * Every note passes the plain-words check or falls to the next provider. A note a
 * person wrote is never replaced, and a better provider's note is not downgraded.
 */
export function notesAdapter(
  providers: NoteProvider[] = [bifrost, claudeCli],
): Adapter {
  return {
    name: "notes",
    label: "What-shipped notes",
    phase: "enrich",
    async run(ctx) {
      const available: NoteProvider[] = [];
      for (const p of providers) if (await p.available()) available.push(p);
      const best = available[0];
      const bestRank = best ? RANK[best.name] : RANK.template;
      const rows = [...ctx.saved.values()].filter((r) => {
        if (r.noteEdited) return false;
        if (!r.note) return true;
        return (
          RANK[r.noteSource ?? "template"] < bestRank ||
          r.noteSource === "template"
        );
      });
      const requests: NoteRequest[] = rows.map((r) => ({
        key: r.sourceKey,
        title: r.title,
        body: r.body,
        kind: r.kind ?? "maintenance",
        linkedIssues: r.linkedIssues,
        files: r.files.map((f) => f.path),
      }));
      const written = new Map<
        string,
        { note: string; source: "model" | "claude-cli" | "template" }
      >();
      const rejected: string[] = [];
      const problems = new Map<string, string>();
      for (const p of available) {
        // Each provider gets two tries: the second one is told why its first note was refused.
        for (let attempt = 0; attempt < 2; attempt++) {
          const todo = requests.filter(
            (r) =>
              !written.has(r.key) && (attempt === 0 || problems.has(r.key)),
          );
          if (!todo.length) break;
          const batches = Array.from(
            { length: Math.ceil(todo.length / BATCH) },
            (_, i) =>
              todo
                .slice(i * BATCH, i * BATCH + BATCH)
                .map((r) => ({ ...r, problem: problems.get(r.key) })),
          );
          problems.clear();
          await mapLimit(batches, 3, async (batch) => {
            try {
              const notes = await p.write(batch);
              for (const [key, note] of notes) {
                const why = noteProblem(note);
                if (why) {
                  rejected.push(
                    `${key} (${p.name}, try ${attempt + 1}): ${why}`,
                  );
                  problems.set(
                    key,
                    `${why}. Write two or three sentences, no code words.`,
                  );
                } else written.set(key, { note, source: p.name });
              }
            } catch (e) {
              rejected.push(
                `${p.name} batch failed: ${e instanceof Error ? e.message.split("\n")[0] : e}`,
              );
            }
          });
        }
      }
      for (const r of requests)
        if (!written.has(r.key))
          written.set(r.key, { note: templateNote(r), source: "template" });

      const bySource: Record<string, number> = {};
      for (const row of rows) {
        const w = written.get(row.sourceKey);
        if (!w) continue;
        // Do not replace a better note with a template one.
        if (
          row.note &&
          w.source === "template" &&
          RANK[row.noteSource ?? "template"] > RANK.template
        )
          continue;
        bySource[w.source] = (bySource[w.source] ?? 0) + 1;
        await ctx.db
          .update(changes)
          .set({ note: w.note, noteSource: w.source })
          .where(eq(changes.id, row.id));
      }
      const all = await ctx.db
        .select({ note: changes.note, src: changes.noteSource })
        .from(changes)
        .where(eq(changes.releaseId, ctx.release.id));
      const unreadable = all.filter(
        (c) => !c.note || noteProblem(c.note),
      ).length;
      return {
        adapter: "notes",
        status: unreadable ? "partial" : "ok",
        found: all.filter((c) => c.note).length,
        summary: `${all.filter((c) => c.note).length} of ${all.length} changes have a note (this run: ${
          Object.entries(bySource)
            .map(([s, n]) => `${n} by ${s}`)
            .join(", ") || "none rewritten"
        }; chain: ${[...available.map((p) => p.name), "template"].join(" → ")})`,
        gaps: [
          ...(available.length < providers.length
            ? [
                {
                  what: "Model through Bifrost not used",
                  why: "No Bifrost key is configured",
                  fix: "Set BIFROST_URL and BIFROST_API_KEY",
                },
              ].filter(() => !available.some((p) => p.name === "model"))
            : []),
          ...(rejected.length
            ? [
                {
                  what: `${rejected.length} drafted notes rejected`,
                  why: "They used code words or were the wrong length",
                  fix: "The next provider in the chain wrote them",
                },
              ]
            : []),
          ...(unreadable
            ? [
                {
                  what: `${unreadable} notes fail the plain-words check`,
                  why: "Even the template kept a code word",
                  fix: "Fix them on the Correct screen",
                },
              ]
            : []),
        ],
        details: { rejected: rejected.slice(0, 50), bySource },
      };
    },
  };
}
