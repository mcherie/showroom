/** A note a client can read: one to three plain sentences, no code words. */
const CODE_PATTERNS: [RegExp, string][] = [
  [/`/, "backticks"],
  [/\b[\w-]+\/[\w./-]+\.\w{1,5}\b/, "a file path"],
  [/\b[\w.-]+\/[\w.-]+\/[\w.-]+/, "a file path"],
  [/(^|\s)_[^_]+_(\s|[.,]|$)|\*\*?[^*]+\*\*?/, "markdown"],
  [/\b\w+\.(tsx?|jsx?|sql|ya?ml|json|md|py|go|css)\b/i, "a file name"],
  [/\b[a-z]+[A-Z][a-zA-Z]*\b/, "a camelCase name"],
  [/\b[a-z]+_[a-z_]+\b/, "a snake_case name"],
  [/\w\(\)/, "a function call"],
  [/(^|\s)#\d+\b/, "a PR or issue number"],
  [
    /\b(PR|repo|commit|merge|refactor|endpoint|RLS|e2e|regex|lockfile|npm|pnpm|TypeScript|schema|migration|null|boolean)\b/,
    "developer jargon",
  ],
  [/=>|::|\{|\}|<\/?\w+>/, "code"],
];

export function sentences(text: string): string[] {
  return text
    .trim()
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/)
    .filter(Boolean);
}

/** Product names that look like code but are plain words to a client. */
const PRODUCT_NAMES =
  /\b(iPhone|iPad|iPod|iOS|iPadOS|macOS|watchOS|iCloud|iMessage|eBay|eSIM|eCommerce|iMac)s?\b/g;

export function noteProblem(note: string): string | undefined {
  const t = note.trim().replace(PRODUCT_NAMES, "Product");
  if (t.length < 20) return "too short";
  if (t.length > 600) return "too long";
  const n = sentences(t).length;
  if (n > 3) return `${n} sentences (at most 3)`;
  for (const [re, what] of CODE_PATTERNS)
    if (re.test(t)) return `contains ${what}`;
  return undefined;
}
