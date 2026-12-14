import { eq } from "drizzle-orm";
import type { Adapter } from "@/collector/types";
import { CHANGE_KINDS, changes } from "@/db/schema";
import { sortChange } from "./sort";

/** Enrich step: give every saved change a kind, unless a person already picked one. */
export const sortByKind: Adapter = {
  name: "sort",
  label: "Sort by kind",
  phase: "enrich",
  async run(ctx) {
    const counts = Object.fromEntries(
      CHANGE_KINDS.map((k) => [k, 0]),
    ) as Record<string, number>;
    let withDb = 0;
    let kept = 0;
    for (const row of ctx.saved.values()) {
      const sorted = sortChange(row);
      if (sorted.kinds.includes("database")) withDb++;
      if (row.kindEdited) {
        kept++;
        counts[row.kind ?? "maintenance"] =
          (counts[row.kind ?? "maintenance"] ?? 0) + 1;
        continue;
      }
      counts[sorted.kind] = (counts[sorted.kind] ?? 0) + 1;
      const [updated] = await ctx.db
        .update(changes)
        .set({
          kind: sorted.kind,
          kinds: sorted.kinds,
          kindReason: sorted.reason,
        })
        .where(eq(changes.id, row.id))
        .returning();
      if (updated) ctx.saved.set(row.sourceKey, updated);
    }
    const line = CHANGE_KINDS.map((k) => `${counts[k]} ${k}`).join(", ");
    return {
      adapter: "sort",
      status: "ok",
      found: ctx.saved.size,
      summary: `${line}. ${withDb} include a database change${kept ? `; ${kept} kept a kind a person set` : ""}`,
      gaps: [],
      details: { counts, withDatabase: withDb },
    };
  },
};
