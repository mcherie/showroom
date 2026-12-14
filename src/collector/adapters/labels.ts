import type { Adapter } from "../types";

export const labels: Adapter = {
  name: "labels",
  label: "Labels",
  phase: "collect",
  async run(ctx) {
    const counts: Record<string, number> = {};
    let labelled = 0;
    for (const d of ctx.drafts.values()) {
      if (d.labels.length) labelled++;
      for (const l of d.labels) counts[l] = (counts[l] ?? 0) + 1;
    }
    const top = Object.entries(counts)
      .sort((a, b) => b[1] - a[1])
      .map(([l, n]) => `${n} ${l}`)
      .join(", ");
    return {
      adapter: "labels",
      status: "ok",
      found: labelled,
      summary: labelled
        ? `${labelled} changes carry labels: ${top}`
        : "No change carries a label",
      gaps:
        labelled < ctx.drafts.size
          ? [
              {
                what: `${ctx.drafts.size - labelled} changes have no label`,
                why: "Labels are optional on GitHub",
                fix: "Sorting falls back to the files changed",
              },
            ]
          : [],
      details: { counts },
    };
  },
};
