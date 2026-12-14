import type { ChangeKind } from "@/db/schema";

/**
 * Sorting rules are data: edit these lists, not the code that reads them.
 * A file takes the kind of the FIRST path rule it matches. "tests" and "docs"
 * are kinds of file only; a change made of them alone is maintenance.
 */
export type FileKind = ChangeKind | "tests" | "docs";

export type PathRule = { kind: FileKind; pattern: RegExp; why: string };
export type LabelRule = { kind: ChangeKind; pattern: RegExp; why: string };

export const PATH_RULES: PathRule[] = [
  {
    kind: "tests",
    pattern:
      /(^|\/)(__tests__|__mocks__|tests?|e2e|cypress|playwright|spec)\/|\.(test|spec)\.[cm]?[jt]sx?$|_test\.(go|py)$|(^|\/)test_[^/]+\.py$/i,
    why: "test files",
  },
  {
    kind: "database",
    pattern:
      /(^|\/)(migrations?|schemas?|seeds?|drizzle|prisma|supabase\/tests)\/|\.sql$|schema\.prisma$/i,
    why: "a migration or schema file",
  },
  {
    kind: "infrastructure",
    pattern:
      /^\.github\/workflows\/|(^|\/)(Dockerfile[^/]*|docker-compose[^/]*\.ya?ml|kilter\.ya?ml|Tiltfile|vercel\.json|netlify\.toml|fly\.toml|Procfile)$|(^|\/)(k8s|helm|terraform|infra|deploy|\.circleci)\//i,
    why: "deploy or infrastructure config",
  },
  {
    kind: "dependencies",
    pattern:
      /(^|\/)(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|yarn\.lock|package-lock\.json|bun\.lockb?|go\.(mod|sum)|Cargo\.(toml|lock)|Gemfile(\.lock)?|requirements[^/]*\.txt|poetry\.lock|pyproject\.toml|uv\.lock|\.npmrc|\.nvmrc)$/i,
    why: "a dependency manifest or lockfile",
  },
  {
    kind: "docs",
    pattern:
      /(^|\/)docs?\/|\.(md|mdx|txt|rst)$|(^|\/)(LICENSE|CHANGELOG|AGENTS|CLAUDE)[^/]*$/i,
    why: "documentation",
  },
  {
    kind: "maintenance",
    pattern:
      /(^|\/)(\.claude|\.cursor|\.codex|\.vscode|\.husky|scripts)\/|(^|\/)(biome\.jsonc?|\.eslintrc[^/]*|eslint\.config\.[^/]+|\.prettierrc[^/]*|tsconfig[^/]*\.json|vitest\.config\.[^/]+|jest\.config\.[^/]+|playwright\.config\.[^/]+|\.gitignore|\.editorconfig)$/i,
    why: "tooling config",
  },
  {
    kind: "backend",
    pattern:
      /(^|\/)(api|server|actions|services?|workers?|jobs|workflows|queues?|middleware|db|database)\/|(^|\/)(route|middleware|instrumentation)\.[cm]?[jt]s$|\.(go|py|rb|java|kt|rs|php|cs|ex|exs)$/i,
    why: "server code (API routes, actions, services)",
  },
  {
    kind: "screen",
    pattern:
      /\.(tsx|jsx|vue|svelte|astro|css|scss|sass|less|html|erb|hbs)$|(^|\/)(components|pages|views|screens|layouts|styles|hooks|public|assets)\//i,
    why: "UI code (pages, components, styles)",
  },
  {
    kind: "backend",
    pattern: /(^|\/)(lib|utils|src)\/.*\.[cm]?[jt]s$/i,
    why: "shared application code",
  },
  { kind: "maintenance", pattern: /.*/, why: "other files" },
];

/** Labels that settle the main kind on their own. */
export const LABEL_RULES: LabelRule[] = [
  {
    kind: "dependencies",
    pattern: /^(dependencies|deps|dependabot|renovate)$/i,
    why: "labelled dependencies",
  },
  {
    kind: "maintenance",
    pattern: /^(maintenance|chore|tests?|refactor|tech[- ]debt|ci)$/i,
    why: "labelled maintenance",
  },
  {
    kind: "infrastructure",
    pattern: /^(infra(structure)?|devops|deploy(ment)?)$/i,
    why: "labelled infrastructure",
  },
];

/** Title prefixes (conventional commits) that settle the main kind. */
export const TITLE_RULES: LabelRule[] = [
  {
    kind: "dependencies",
    pattern: /^(build|fix|chore)\(deps\)|^(bump|update) [\w@/.-]+ from /i,
    why: "a dependency update by its title",
  },
  {
    kind: "maintenance",
    pattern: /^(test|tests|chore|ci|docs|style|refactor)(\(|:)/i,
    why: "a maintenance change by its title",
  },
];

/** Product kinds compete on lines changed; screen work counts a little more, since a client sees it. */
export const KIND_WEIGHT: Record<ChangeKind, number> = {
  screen: 1.5,
  backend: 1,
  database: 0.75,
  infrastructure: 1,
  dependencies: 0.5,
  maintenance: 0.5,
};

/** A change whose UI files carry at least this share of its product lines is a screen change: the client can see it. */
export const SCREEN_SHARE = 0.25;

export const PRODUCT_KINDS: ChangeKind[] = ["screen", "backend", "database"];
