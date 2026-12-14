import { and, eq, like, notInArray } from "drizzle-orm";
import type { Db } from "@/db";
import { type EvidenceType, evidence } from "@/db/schema";

export type EvidenceItem = {
  key: string;
  type: EvidenceType;
  label: string;
  text?: string | null;
  storageKey?: string | null;
  url?: string | null;
  origin: "pr-body" | "capture" | "derived";
  phase?: "before" | "after" | null;
  width?: number | null;
  height?: number | null;
  position?: number;
};

/**
 * Save the evidence one adapter produced for a change. The adapter owns every
 * key under `prefix`: keys it did not produce this run are removed, so a
 * re-run updates and never duplicates.
 */
export async function saveEvidence(
  db: Db,
  changeId: number,
  prefix: string,
  items: EvidenceItem[],
) {
  for (const [i, item] of items.entries()) {
    const values = {
      changeId,
      key: item.key,
      type: item.type,
      label: item.label,
      text: item.text ?? null,
      storageKey: item.storageKey ?? null,
      url: item.url ?? null,
      origin: item.origin,
      phase: item.phase ?? null,
      width: item.width ?? null,
      height: item.height ?? null,
      position: item.position ?? i,
    };
    await db
      .insert(evidence)
      .values(values)
      .onConflictDoUpdate({
        target: [evidence.changeId, evidence.key],
        set: values,
      });
  }
  const keep = items.map((i) => i.key);
  await db
    .delete(evidence)
    .where(
      and(
        eq(evidence.changeId, changeId),
        like(evidence.key, `${prefix}%`),
        ...(keep.length ? [notInArray(evidence.key, keep)] : []),
      ),
    );
}
