import type { Adapter } from "../types";

/** Feature-flag calls in diffs. Detected and reported only; no flag service is read. */
const FLAG_PATTERNS: [RegExp, string][] = [
  [
    /\b(useFeatureFlag(?:Enabled|Variant(?:Key)?|Payload)?|isFeatureEnabled|getFeatureFlag(?:Payload)?)\s*\(\s*["'`]([\w-]+)/g,
    "PostHog",
  ],
  [
    /\b(?:useFlags|variation|boolVariation)\s*\(\s*["'`]([\w-]+)/g,
    "LaunchDarkly",
  ],
  [/\b(?:isEnabled|useFlag)\s*\(\s*["'`]([\w-]+)/g, "Unleash or similar"],
  [
    /\b(?:useFeatureIsOn|isOn|useFeatureValue)\s*\(\s*["'`]([\w-]+)/g,
    "GrowthBook",
  ],
  [/\bflagsmith\.(?:hasFeature|getValue)\s*\(\s*["'`]([\w-]+)/g, "Flagsmith"],
];

export function detectFlags(patch: string): string[] {
  const found = new Set<string>();
  const added = patch
    .split("\n")
    .filter((l) => l.startsWith("+"))
    .join("\n");
  for (const [re, vendor] of FLAG_PATTERNS) {
    for (const m of added.matchAll(re))
      found.add(`${m[m.length - 1]} (${vendor})`);
  }
  return [...found];
}

export const flags: Adapter = {
  name: "flags",
  label: "Feature flags",
  phase: "collect",
  async run(ctx) {
    let n = 0;
    for (const d of ctx.drafts.values()) {
      const found = [
        ...new Set(
          d.files.flatMap((f) => (f.patch ? detectFlags(f.patch) : [])),
        ),
      ];
      if (found.length) {
        d.meta.flags = found;
        n++;
      }
    }
    return {
      adapter: "flags",
      status: "ok",
      found: n,
      summary: n
        ? `${n} changes add a feature-flag check (detected in the diff, not read from a flag service)`
        : "No feature-flag checks added in this release",
      gaps: [
        {
          what: "Flag state is not known",
          why: "Showroom detects flags in code only; it reads no flag service (out of scope)",
          fix: "Mention on the Correct screen, in the note, whether a flagged change is switched on",
        },
      ],
    };
  },
};
