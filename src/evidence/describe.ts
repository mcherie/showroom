import { fileKind } from "@/sorting/sort";

/** Plain-words descriptions of what a change did, read from its files and diffs. */
export type FileChange = {
  path: string;
  status: string;
  additions: number;
  deletions: number;
  patch?: string;
};

const added = (patch?: string) =>
  (patch ?? "")
    .split("\n")
    .filter((l) => l.startsWith("+") && !l.startsWith("+++"))
    .map((l) => l.slice(1))
    .join("\n");
const removed = (patch?: string) =>
  (patch ?? "")
    .split("\n")
    .filter((l) => l.startsWith("-") && !l.startsWith("---"))
    .map((l) => l.slice(1))
    .join("\n");

/** "valuationRegister" / "valuation-register" → "valuation register" */
export function words(name: string): string {
  return name
    .replace(/\.[^.]+$/, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[-_.]+/g, " ")
    .toLowerCase()
    .trim();
}

/** The URL path of a Next.js app-router file, without route groups. */
export function routePath(path: string): string | undefined {
  const m = path.match(/(?:^|\/)app\/(.*?)\/?(route|page)\.[cm]?[jt]sx?$/);
  if (!m) return undefined;
  const segs = (m[1] ?? "")
    .split("/")
    .filter((s) => s && !/^\(.*\)$/.test(s) && !s.startsWith("@"));
  return `/${segs.join("/")}`;
}

export function describeBackend(files: FileChange[]) {
  const routes: string[] = [];
  const actions: string[] = [];
  const modules: { name: string; lines: number }[] = [];
  const tests: { path: string; lines: number }[] = [];
  for (const f of files) {
    const kind = fileKind(f.path).kind;
    if (kind === "tests") {
      tests.push({ path: f.path, lines: f.additions + f.deletions });
      continue;
    }
    if (/(^|\/)route\.[cm]?[jt]s$/.test(f.path)) {
      const methods = [
        ...new Set(
          [
            ...added(f.patch).matchAll(
              /export\s+(?:async\s+)?(?:function|const)\s+(GET|POST|PUT|PATCH|DELETE)\b/g,
            ),
          ].map((m) => m[1]),
        ),
      ];
      const verb =
        f.status === "added"
          ? "new"
          : f.status === "removed"
            ? "removed"
            : "changed";
      routes.push(
        `${methods.length ? `${methods.join(", ")} ` : ""}${routePath(f.path)} (${verb})`,
      );
      continue;
    }
    if (kind !== "backend") continue;
    const body = added(f.patch);
    if (/(^|\/)actions\//.test(f.path) || /["']use server["']/.test(body)) {
      const names = [
        ...body.matchAll(/export\s+(?:async\s+)?function\s+(\w+)/g),
      ].map((m) => words(m[1] ?? ""));
      actions.push(
        ...(names.length ? names : [words(f.path.split("/").pop() ?? "")]),
      );
      continue;
    }
    modules.push({
      name: words(f.path.split("/").pop() ?? f.path),
      lines: f.additions + f.deletions,
    });
  }
  modules.sort((a, b) => b.lines - a.lines);
  const parts: string[] = [];
  if (routes.length) parts.push(`Routes: ${routes.join("; ")}.`);
  if (actions.length)
    parts.push(
      `Server actions: ${[...new Set(actions)].slice(0, 8).join(", ")}.`,
    );
  if (modules.length)
    parts.push(
      `Logic changed in: ${[...new Set(modules.map((m) => m.name))].slice(0, 6).join(", ")}${modules.length > 6 ? ` and ${modules.length - 6} more` : ""}.`,
    );
  return { text: parts.join(" "), routes, actions, tests };
}

export type DbShape = {
  lines: string[];
  touchesExistingData: boolean;
  touching: string[];
};

/** What data changed shape in migration or schema SQL, and whether existing rows were touched. */
export function describeDatabase(files: FileChange[]): DbShape {
  const lines = new Set<string>();
  const touching = new Set<string>();
  const created = new Set<string>();
  const sqlFiles = files.filter(
    (f) =>
      fileKind(f.path).kind === "database" &&
      /\.sql$/i.test(f.path) &&
      !/(^|\/)tests?\//.test(f.path),
  );
  const name = (s?: string) =>
    (s ?? "").replace(/"/g, "").replace(/^public\./i, "");
  for (const f of sqlFiles) {
    const sql = added(f.patch);
    for (const m of sql.matchAll(
      /create\s+table\s+(?:if\s+not\s+exists\s+)?([\w."]+)/gi,
    )) {
      created.add(name(m[1]));
      lines.add(`New table ${name(m[1])}`);
    }
    for (const m of sql.matchAll(
      /alter\s+table\s+(?:if\s+exists\s+)?(?:only\s+)?([\w."]+)\s+([\s\S]*?);/gi,
    )) {
      const t = name(m[1]);
      const body = m[2] ?? "";
      for (const c of body.matchAll(
        /add\s+column\s+(?:if\s+not\s+exists\s+)?([\w"]+)/gi,
      ))
        lines.add(`New column ${t}.${name(c[1])}`);
      for (const c of body.matchAll(
        /drop\s+column\s+(?:if\s+exists\s+)?([\w"]+)/gi,
      )) {
        lines.add(`Removed column ${t}.${name(c[1])}`);
        touching.add(`drops ${t}.${name(c[1])}`);
      }
      for (const c of body.matchAll(
        /alter\s+column\s+([\w"]+)\s+(?:set\s+data\s+)?type/gi,
      )) {
        lines.add(`Changed the type of ${t}.${name(c[1])}`);
        touching.add(`retypes ${t}.${name(c[1])}`);
      }
      if (/enable\s+row\s+level\s+security/i.test(body))
        lines.add(`Row-level security on ${t}`);
    }
    for (const m of sql.matchAll(
      /drop\s+table\s+(?:if\s+exists\s+)?([\w."]+)/gi,
    )) {
      lines.add(`Removed table ${name(m[1])}`);
      touching.add(`drops ${name(m[1])}`);
    }
    for (const m of sql.matchAll(
      /create\s+policy\s+"?([^"\n]+?)"?\s+on\s+([\w."]+)/gi,
    ))
      lines.add(`Access rule "${m[1]}" on ${name(m[2])}`);
    for (const m of sql.matchAll(
      /create\s+(?:unique\s+)?index\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?[\w"]*\s*on\s+([\w."]+)/gi,
    ))
      lines.add(`New index on ${name(m[1])}`);
    for (const m of sql.matchAll(
      /create\s+(?:or\s+replace\s+)?function\s+([\w."]+)/gi,
    ))
      lines.add(`Database function ${name(m[1])}`);
    for (const m of sql.matchAll(/create\s+type\s+([\w."]+)/gi))
      lines.add(`New type ${name(m[1])}`);
    for (const m of sql.matchAll(
      /\b(update|delete\s+from|insert\s+into)\s+([\w."]+)/gi,
    )) {
      const t = name(m[2]);
      if (!created.has(t))
        touching.add(`${(m[1] ?? "").toLowerCase().replace(/\s+/g, " ")} ${t}`);
    }
    if (!f.patch && f.additions + f.deletions > 0)
      lines.add(`${f.path.split("/").pop()} changed (diff too large to read)`);
  }
  if (
    !sqlFiles.length &&
    files.some((f) => fileKind(f.path).kind === "database")
  )
    lines.add("Database test or seed files changed; no schema change");
  return {
    lines: [...lines],
    touchesExistingData: touching.size > 0,
    touching: [...touching],
  };
}

/** Version bumps in manifests, e.g. "glob 10.4.1 → 10.4.5". */
export function describeDependencies(files: FileChange[]): string {
  const bumps = new Map<string, { from?: string; to?: string }>();
  for (const f of files) {
    if (!/(package\.json|pnpm-workspace\.yaml)$/.test(f.path)) continue;
    const re = /^\s*"?(@?[\w./-]+)"?\s*:\s*"([^"]+)"/gm;
    for (const m of removed(f.patch).matchAll(re))
      bumps.set(m[1] ?? "", { ...bumps.get(m[1] ?? ""), from: m[2] });
    for (const m of added(f.patch).matchAll(re))
      bumps.set(m[1] ?? "", { ...bumps.get(m[1] ?? ""), to: m[2] });
  }
  const list = [...bumps.entries()]
    .filter(
      ([n, v]) => !/^(version|name|packageManager)$/.test(n) && v.from !== v.to,
    )
    .map(([n, v]) =>
      v.from && v.to
        ? `${n} ${v.from} → ${v.to}`
        : v.to
          ? `${n} ${v.to} added`
          : `${n} removed`,
    );
  const lock = files.find((f) => /lock/i.test(f.path));
  if (list.length)
    return `Updated ${list.slice(0, 6).join(", ")}${list.length > 6 ? ` and ${list.length - 6} more` : ""}.`;
  if (lock)
    return `Updated locked package versions (${lock.additions + lock.deletions} lines in ${lock.path.split("/").pop()}).`;
  return "Updated packages.";
}

/** One line for maintenance and infrastructure work. */
export function describeBehindTheScenes(files: FileChange[]): string {
  const groups = new Map<string, { n: number; lines: number }>();
  for (const f of files) {
    const k = fileKind(f.path).kind;
    const label =
      k === "tests"
        ? "test files"
        : k === "docs"
          ? "docs"
          : k === "infrastructure"
            ? "deploy config"
            : k === "dependencies"
              ? "package files"
              : k === "maintenance"
                ? "tooling"
                : "code files";
    const g = groups.get(label) ?? { n: 0, lines: 0 };
    groups.set(label, {
      n: g.n + 1,
      lines: g.lines + f.additions + f.deletions,
    });
  }
  if (!groups.size) return "No files changed.";
  return `Touched ${[...groups.entries()].map(([l, g]) => `${g.n} ${g.n === 1 ? l.replace(/s$/, "") : l}`).join(", ")} (${[...groups.values()].reduce((n, g) => n + g.lines, 0)} lines).`;
}

/** A page address a client can open for a screen change, when its route has no unknown parts. */
export function tryItPath(files: FileChange[]): string | undefined {
  for (const f of files) {
    const p = /page\.[cm]?[jt]sx?$/.test(f.path)
      ? routePath(f.path)
      : undefined;
    if (p && !p.includes("[")) return p;
  }
  return undefined;
}
