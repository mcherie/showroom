import type { Change, ChangeKind } from "@/db/schema";

/** Kinds a client walks through one at a time; the rest are grouped as "Behind the scenes". */
export const STEP_KINDS: ChangeKind[] = ["screen", "backend", "database"];
const ORDER: Record<string, number> = { screen: 0, backend: 1, database: 2 };

export const KIND_LABEL: Record<ChangeKind, string> = {
  screen: "Screen",
  backend: "Backend",
  database: "Database",
  infrastructure: "Infrastructure",
  dependencies: "Dependencies",
  maintenance: "Maintenance",
};

export type Step =
  | { type: "change"; index: number; change: Change; alsoIn: Change[] }
  | { type: "behind"; index: number; changes: Change[] };

/**
 * The walkthrough: one step per visible screen, backend or database change (merged
 * changes fold into the one they were merged into), then one "Behind the scenes" step.
 */
export function walkthroughSteps(all: Change[]): Step[] {
  const shown = all.filter((c) => !c.hidden && !c.mergedIntoId);
  const merged = all.filter((c) => !c.hidden && c.mergedIntoId);
  const main = shown
    .filter((c) => STEP_KINDS.includes(c.kind ?? "maintenance"))
    .sort(
      (a, b) =>
        (ORDER[a.kind ?? ""] ?? 9) - (ORDER[b.kind ?? ""] ?? 9) ||
        a.position - b.position,
    );
  const behind = shown
    .filter((c) => !STEP_KINDS.includes(c.kind ?? "maintenance"))
    .sort((a, b) => a.position - b.position);
  const steps: Step[] = main.map((change, index) => ({
    type: "change",
    index,
    change,
    alsoIn: merged.filter((m) => m.mergedIntoId === change.id),
  }));
  if (behind.length) {
    const alsoBehind = merged.filter((m) =>
      behind.some((b) => b.id === m.mergedIntoId),
    );
    steps.push({
      type: "behind",
      index: steps.length,
      changes: [...behind, ...alsoBehind],
    });
  }
  return steps;
}

export type Decision = "approved" | "changes-requested";
export type StepStatus = "approved" | "changes-requested" | "waiting";

/** A step's status from the latest client sign-offs of its changes. */
export function stepStatus(
  step: Step,
  decisions: Map<number, Decision>,
): StepStatus {
  const ids =
    step.type === "change" ? [step.change.id] : step.changes.map((c) => c.id);
  const ds = ids.map((id) => decisions.get(id));
  if (ds.some((d) => d === "changes-requested")) return "changes-requested";
  if (ds.length && ds.every((d) => d === "approved")) return "approved";
  return "waiting";
}
