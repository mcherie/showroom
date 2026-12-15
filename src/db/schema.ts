import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/**
 * How a project picks the work that belongs in one release.
 * - dates: merged between `from` and `to` (inclusive, ISO dates)
 * - tags: commits between two git tags
 * - milestone: PRs in a GitHub milestone
 */
export type ReleaseRule =
  | { kind: "dates"; from: string; to: string }
  | { kind: "tags"; fromTag: string; toTag: string }
  | { kind: "milestone"; milestone: string };

/** Optional recipe for Showroom's own screenshots of a project. Secrets are named, never stored here. */
export type CaptureRecipe = {
  /** Base URL of a running production build after the release. */
  baseUrl?: string;
  /** Optional base URL of a build from before the release, for before shots. */
  beforeUrl?: string;
  /** Or: look at each change on its own Vercel preview, found through GitHub's deployments. */
  previews?: {
    /** The GitHub deployment environment of the previews; no other environment is ever opened. */
    environment: string;
    /** Name of the environment variable with Vercel's protection bypass for automation. */
    bypassEnv?: string;
  };
  /** Pages to capture; a page with `files` is shot only for changes touching a file under one of those prefixes. */
  pages?: {
    path: string;
    files?: string[];
    name?: string;
    /** Sign in as this seeded test account instead of signIn.email. */
    as?: string;
    /** Open this path first, for apps that load data into the browser on one page and show it on another. */
    via?: string;
    /** Scroll this text into view first. */
    scrollTo?: string;
    /** 1280 and 390 unless given. */
    widths?: number[];
  }[];
  /** Sign in as a seeded test account (an address at .test, .example or example.com only). */
  signIn?: {
    path: string;
    email: string;
    /** Name of the environment variable holding the password; never the password itself. */
    passwordEnv?: string;
    /** Or: a test-logins address that answers {password} when sent the list's own password. */
    testLogins?: { path: string; passwordEnv: string };
    emailField?: string;
    passwordField?: string;
    submit?: string;
  };
  /** POST paths that only read (signing a photo address, say). Every other write is blocked. */
  readOnlyPosts?: string[];
  /** Next.js server actions, by function name, that only read. */
  readOnlyActions?: string[];
  /** Texts that mean a page has nothing to show; a page with one is not kept as a screenshot. */
  emptyTexts?: string[];
  notes?: string;
};

/** What gathering adapters learned about a change beyond the columns. */
export type ChangeMeta = {
  headSha?: string;
  /** Tip of the target branch when the PR was last updated. */
  baseSha?: string;
  mergeSha?: string;
  bodyHtml?: string;
  deploys?: {
    via: string;
    environment?: string;
    at: string;
    status: string;
    url?: string;
  }[];
  flags?: string[];
  issueRefsFromBody?: number[];
};

export const CHANGE_KINDS = [
  "screen",
  "backend",
  "database",
  "infrastructure",
  "dependencies",
  "maintenance",
] as const;
export type ChangeKind = (typeof CHANGE_KINDS)[number];

export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  /** GitHub `owner/name`. */
  repo: text("repo").notNull(),
  releaseRule: jsonb("release_rule").$type<ReleaseRule>().notNull(),
  tryItUrl: text("try_it_url"),
  captureRecipe: jsonb("capture_recipe").$type<CaptureRecipe>(),
  /** Read-only GitHub token, encrypted (AES-GCM, see src/lib/crypto.ts). */
  githubTokenEncrypted: text("github_token_encrypted"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** Who may see a project. Team members see every project; clients see only theirs. */
export const members = pgTable(
  "members",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role").$type<"team" | "client">().notNull(),
  },
  (t) => [uniqueIndex("members_project_email").on(t.projectId, t.email)],
);

export const releases = pgTable(
  "releases",
  {
    id: serial("id").primaryKey(),
    projectId: integer("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    rule: jsonb("rule").$type<ReleaseRule>().notNull(),
    status: text("status")
      .$type<"draft" | "published">()
      .notNull()
      .default("draft"),
    gatheredAt: timestamp("gathered_at", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("releases_project").on(t.projectId)],
);

/** One item of shipped work: a merged PR, or a commit when the repo has no PRs. */
export const changes = pgTable(
  "changes",
  {
    id: serial("id").primaryKey(),
    releaseId: integer("release_id")
      .notNull()
      .references(() => releases.id, { onDelete: "cascade" }),
    /** Stable key for idempotent gathering: `pr:123` or `commit:<sha>`. */
    sourceKey: text("source_key").notNull(),
    origin: text("origin").$type<"pr" | "commit">().notNull(),
    number: integer("number"),
    sha: text("sha"),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    author: text("author"),
    url: text("url").notNull(),
    mergedAt: timestamp("merged_at", { withTimezone: true }),
    labels: jsonb("labels").$type<string[]>().notNull().default([]),
    files: jsonb("files")
      .$type<
        { path: string; status: string; additions: number; deletions: number }[]
      >()
      .notNull()
      .default([]),
    linkedIssues: jsonb("linked_issues")
      .$type<{ number: number; title: string; url: string }[]>()
      .notNull()
      .default([]),
    checks: jsonb("checks")
      .$type<{ name: string; conclusion: string | null }[]>()
      .notNull()
      .default([]),
    meta: jsonb("meta").$type<ChangeMeta>().notNull().default({}),
    kind: text("kind").$type<ChangeKind>(),
    /** Every kind that applies, main kind first. */
    kinds: jsonb("kinds").$type<ChangeKind[]>().notNull().default([]),
    kindReason: text("kind_reason"),
    /** Set when a person picked the kind; gathering never overwrites it. */
    kindEdited: boolean("kind_edited").notNull().default(false),
    note: text("note"),
    noteSource: text("note_source").$type<
      "model" | "claude-cli" | "template" | "person"
    >(),
    noteEdited: boolean("note_edited").notNull().default(false),
    hidden: boolean("hidden").notNull().default(false),
    /** When merged into another change, the walkthrough shows that one only. */
    mergedIntoId: integer("merged_into_id"),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("changes_release_source").on(t.releaseId, t.sourceKey),
    index("changes_release").on(t.releaseId),
  ],
);

/** What each gathering source found for a release, and its gaps. */
export const sources = pgTable(
  "sources",
  {
    id: serial("id").primaryKey(),
    releaseId: integer("release_id")
      .notNull()
      .references(() => releases.id, { onDelete: "cascade" }),
    adapter: text("adapter").notNull(),
    status: text("status").$type<"ok" | "partial" | "failed">().notNull(),
    found: integer("found").notNull().default(0),
    summary: text("summary").notNull().default(""),
    gaps: jsonb("gaps")
      .$type<{ what: string; why: string; fix?: string }[]>()
      .notNull()
      .default([]),
    details: jsonb("details").$type<Record<string, unknown>>(),
    ranAt: timestamp("ran_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("sources_release_adapter").on(t.releaseId, t.adapter)],
);

export const EVIDENCE_TYPES = [
  "screenshot",
  "try-it",
  "summary",
  "routes",
  "tests",
  "schema",
  "missing",
] as const;
export type EvidenceType = (typeof EVIDENCE_TYPES)[number];

export const evidence = pgTable(
  "evidence",
  {
    id: serial("id").primaryKey(),
    changeId: integer("change_id")
      .notNull()
      .references(() => changes.id, { onDelete: "cascade" }),
    /** Stable key for idempotent gathering, unique per change. */
    key: text("key").notNull(),
    type: text("type").$type<EvidenceType>().notNull(),
    label: text("label").notNull(),
    /** Plain-words text (summary, routes, schema, the reason a thing is missing). */
    text: text("text"),
    /** Storage key of an image (Garage), or an outside URL for a link. */
    storageKey: text("storage_key"),
    url: text("url"),
    origin: text("origin").$type<"pr-body" | "capture" | "derived">(),
    /** For screenshots: before or after the change. */
    phase: text("phase").$type<"before" | "after">(),
    width: integer("width"),
    height: integer("height"),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("evidence_change_key").on(t.changeId, t.key)],
);

export const comments = pgTable(
  "comments",
  {
    id: serial("id").primaryKey(),
    changeId: integer("change_id")
      .notNull()
      .references(() => changes.id, { onDelete: "cascade" }),
    evidenceId: integer("evidence_id").references(() => evidence.id, {
      onDelete: "set null",
    }),
    author: text("author").notNull(),
    authorName: text("author_name"),
    body: text("body").notNull(),
    /** Pin position as a fraction (0..1) of the evidence image. */
    pinX: real("pin_x"),
    pinY: real("pin_y"),
    resolved: boolean("resolved").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("comments_change").on(t.changeId)],
);

export const signoffs = pgTable(
  "signoffs",
  {
    id: serial("id").primaryKey(),
    changeId: integer("change_id")
      .notNull()
      .references(() => changes.id, { onDelete: "cascade" }),
    author: text("author").notNull(),
    authorName: text("author_name"),
    decision: text("decision")
      .$type<"approved" | "changes-requested">()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("signoffs_change_author").on(t.changeId, t.author)],
);

/** Cached GitHub responses, so a re-run or a rate limit reads from here. */
export const githubCache = pgTable("github_cache", {
  key: text("key").primaryKey(),
  etag: text("etag"),
  body: jsonb("body").notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true })
    .notNull()
    .default(sql`now()`),
});

export type Project = typeof projects.$inferSelect;
export type Release = typeof releases.$inferSelect;
export type Change = typeof changes.$inferSelect;
export type Source = typeof sources.$inferSelect;
export type Evidence = typeof evidence.$inferSelect;
export type Comment = typeof comments.$inferSelect;
export type Signoff = typeof signoffs.$inferSelect;
