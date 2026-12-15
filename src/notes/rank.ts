import type { Change } from "@/db/schema";

/** Better note writers rank higher; a note is never replaced by a worse one. */
export const RANK = {
  template: 0,
  "claude-cli": 1,
  model: 2,
  person: 3,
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
