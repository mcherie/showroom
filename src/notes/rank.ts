import type { Change } from "@/db/schema";

/**
 * Better note writers rank higher, and only a higher one may replace a note. Both Claude routes
 * rank the same: a note a client may already have read is not reworded by a later gathering.
 */
export const RANK = {
  template: 0,
  "claude-cli": 1,
  model: 1,
  person: 2,
} as const;

/** May a note from `source` replace the one this change has? Never one a person wrote. */
export function mayReplaceNote(
  current: Pick<Change, "note" | "noteSource" | "noteEdited">,
  source: "model" | "claude-cli" | "template",
): boolean {
  if (current.noteEdited || current.noteSource === "person") return false;
  if (!current.note) return true;
  return RANK[source] > RANK[current.noteSource ?? "template"];
}
