import type { Change, Evidence } from "@/db/schema";

/** The numbers on the Gather screen. docs/gathering.md quotes the same numbers. */
export function gatherStats(list: Change[], ev: Evidence[]) {
  const shots = new Set(
    ev.filter((e) => e.type === "screenshot").map((e) => e.changeId),
  );
  const of = (k: string) => list.filter((c) => c.kind === k);
  const screen = of("screen");
  return {
    total: list.length,
    prs: list.filter((c) => c.origin === "pr").length,
    commits: list.filter((c) => c.origin === "commit").length,
    screen: screen.length,
    screenWithShots: screen.filter((c) => shots.has(c.id)).length,
    backend: of("backend").length,
    database: of("database").length,
    behind: list.filter(
      (c) => !["screen", "backend", "database"].includes(c.kind ?? ""),
    ).length,
    withDatabaseChange: list.filter((c) => c.kinds.includes("database")).length,
  };
}
