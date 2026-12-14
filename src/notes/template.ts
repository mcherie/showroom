import type { ChangeKind } from "@/db/schema";
import { noteProblem } from "./validate";

export type NoteInput = {
  title: string;
  body: string;
  kind: ChangeKind;
  linkedIssues: { title: string }[];
};

/** Strip what a client cannot read from a PR title. */
export function plainTitle(title: string): string {
  return title
    .replace(/^\w+(\([^)]*\))?!?:\s*/, "") // conventional-commit prefix
    .replace(/\s*\((?:#\d+[^)]*)\)\s*/g, " ")
    .replace(/\s*#\d+\b/g, "")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function capitalise(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function asSentence(s: string) {
  const t = capitalise(s.trim());
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

/** The first plain sentence of a PR description that passes the code-word check. */
function plainLine(body: string): string | undefined {
  const text = body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#+.*$/gm, " ")
    .replace(/^\s*[_*].*[_*]\s*$/gm, " ")
    .replace(/^\s*\w+ summary:\s*/gim, "")
    .replace(/^\s*[-*|>].*$/gm, " ");
  for (const raw of text.split(/(?<=[.!?])\s+|\n{2,}/)) {
    const s = raw.replace(/\s+/g, " ").trim();
    if (s.length < 30 || s.length > 220) continue;
    if (!noteProblem(asSentence(s))) return asSentence(s);
  }
  return undefined;
}

const KIND_LEAD: Record<ChangeKind, string> = {
  screen: "People using the app will see this change.",
  backend:
    "This works behind the screens, so nothing looks different, but the app behaves as described.",
  database: "This changes how the app stores its information.",
  infrastructure:
    "Behind-the-scenes work on how the app is built and deployed.",
  dependencies:
    "Behind-the-scenes work: the app's building blocks were updated to current, safer versions.",
  maintenance:
    "Behind-the-scenes work that keeps the app reliable; nothing changes for people using it.",
};

/** The last link of the chain: a note from the PR title and description, no model needed. */
export function templateNote(input: NoteInput): string {
  const title = plainTitle(input.title);
  const first = noteProblem(asSentence(title)) ? undefined : asSentence(title);
  if (
    input.kind === "dependencies" ||
    input.kind === "maintenance" ||
    input.kind === "infrastructure"
  ) {
    return [KIND_LEAD[input.kind], first].filter(Boolean).join(" ");
  }
  const second = plainLine(input.body);
  const issue = input.linkedIssues[0]?.title;
  const why =
    issue &&
    !noteProblem(asSentence(`It answers the request "${plainTitle(issue)}"`))
      ? asSentence(`It answers the request "${plainTitle(issue)}"`)
      : undefined;
  const parts = [
    first ?? KIND_LEAD[input.kind],
    second ?? why ?? (first ? KIND_LEAD[input.kind] : undefined),
  ].filter(Boolean) as string[];
  return parts.slice(0, 3).join(" ");
}
