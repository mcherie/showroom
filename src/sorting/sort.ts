import { CHANGE_KINDS, type ChangeKind } from "@/db/schema";
import {
  type FileKind,
  KIND_WEIGHT,
  LABEL_RULES,
  PATH_RULES,
  PRODUCT_KINDS,
  SCREEN_SHARE,
  TITLE_RULES,
} from "./rules";

export type SortInput = {
  title: string;
  labels: string[];
  files: { path: string; additions: number; deletions: number }[];
};

export type SortResult = {
  kind: ChangeKind;
  /** Every kind present, main kind first. */
  kinds: ChangeKind[];
  reason: string;
  fileKinds: Record<string, FileKind>;
};

export function fileKind(path: string): { kind: FileKind; why: string } {
  for (const rule of PATH_RULES)
    if (rule.pattern.test(path)) return { kind: rule.kind, why: rule.why };
  return { kind: "maintenance", why: "other files" };
}

/** Sort one change into a kind from its labels, title and files changed. */
export function sortChange(input: SortInput): SortResult {
  const fileKinds: Record<string, FileKind> = {};
  const score = new Map<ChangeKind, number>();
  const whyByKind = new Map<ChangeKind, string>();
  for (const f of input.files) {
    const { kind, why } = fileKind(f.path);
    fileKinds[f.path] = kind;
    const asKind: ChangeKind =
      kind === "tests" || kind === "docs" ? "maintenance" : kind;
    const lines = Math.max(1, f.additions + f.deletions);
    score.set(asKind, (score.get(asKind) ?? 0) + lines * KIND_WEIGHT[asKind]);
    if (!whyByKind.has(asKind))
      whyByKind.set(asKind, kind === "tests" ? "test files" : why);
  }
  const ranked = CHANGE_KINDS.filter((k) => score.has(k)).sort(
    (a, b) => (score.get(b) ?? 0) - (score.get(a) ?? 0),
  );

  let kind: ChangeKind | undefined;
  let reason = "";
  const label = input.labels
    .map((l) => ({ l, rule: LABEL_RULES.find((r) => r.pattern.test(l)) }))
    .find((x) => x.rule);
  const title = TITLE_RULES.find((r) => r.pattern.test(input.title));
  if (label?.rule) {
    kind = label.rule.kind;
    reason = `${label.rule.why} ("${label.l}")`;
  } else if (title) {
    kind = title.kind;
    reason = title.why;
  } else {
    const productTotal = PRODUCT_KINDS.reduce(
      (n, k) => n + (score.get(k) ?? 0),
      0,
    );
    const screenShare = productTotal
      ? (score.get("screen") ?? 0) / productTotal
      : 0;
    const top = ranked.find((k) => PRODUCT_KINDS.includes(k));
    const product = screenShare >= SCREEN_SHARE ? "screen" : top;
    kind = product ?? ranked[0] ?? "maintenance";
    reason = product
      ? product === "screen" && top !== "screen"
        ? `it changes what people see (UI code is ${Math.round(screenShare * 100)}% of the product change)`
        : `most of the change is ${whyByKind.get(product)}`
      : ranked[0]
        ? `only ${whyByKind.get(ranked[0])}`
        : "no files changed";
  }
  const kinds = [kind, ...ranked.filter((k) => k !== kind)];
  if (score.has("database") && kind !== "database")
    reason += "; includes a database change";
  return { kind, kinds, reason, fileKinds };
}
