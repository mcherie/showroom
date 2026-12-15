import type { Db } from "@/db";
import type {
  Change,
  ChangeMeta,
  Project,
  Release,
  ReleaseRule,
} from "@/db/schema";
import type { GitHub } from "./github";

/** A change as the adapters build it up, before it is saved. */
export type ChangeDraft = {
  sourceKey: string;
  origin: "pr" | "commit";
  number?: number;
  sha?: string;
  title: string;
  body: string;
  author?: string;
  url: string;
  mergedAt?: Date;
  labels: string[];
  files: {
    path: string;
    status: string;
    additions: number;
    deletions: number;
    patch?: string;
  }[];
  linkedIssues: { number: number; title: string; url: string }[];
  checks: { name: string; conclusion: string | null }[];
  meta: ChangeMeta;
};

export type SourceResult = {
  adapter: string;
  status: "ok" | "partial" | "failed";
  found: number;
  summary: string;
  /** Every gap says what is missing, why, and the fix (docs/gathering.md lists them all). */
  gaps: { what: string; why: string; fix: string }[];
  details?: Record<string, unknown>;
};

export type GatherContext = {
  db: Db;
  gh: GitHub;
  project: Project;
  release: Release;
  owner: string;
  repo: string;
  rule: ReleaseRule;
  /** Drafts keyed by sourceKey, in merge order. */
  drafts: Map<string, ChangeDraft>;
  /** Saved rows, filled after the drafts are written. */
  saved: Map<string, Change>;
  /** Why a screen change got no screenshot from Showroom, by sourceKey; set by the capture. */
  captureWhy?: Map<string, string>;
  log: (msg: string) => void;
};

/** A gathering source. `collect` adapters run before the changes are saved, `enrich` ones after. */
export type Adapter = {
  name: string;
  label: string;
  phase: "collect" | "enrich";
  run: (ctx: GatherContext) => Promise<SourceResult>;
};
