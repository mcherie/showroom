import { mapLimit } from "../github";
import type { Adapter } from "../types";

type FileItem = {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  patch?: string;
};

export const files: Adapter = {
  name: "files",
  label: "Files changed",
  phase: "collect",
  async run(ctx) {
    const drafts = [...ctx.drafts.values()];
    let total = 0;
    const noPatch: string[] = [];
    await mapLimit(drafts, 6, async (d) => {
      const list =
        d.origin === "pr"
          ? await ctx.gh.paginate<FileItem>(
              `/repos/${ctx.owner}/${ctx.repo}/pulls/${d.number}/files`,
              {},
              30,
            )
          : ((
              await ctx.gh.get<{ files?: FileItem[] }>(
                `/repos/${ctx.owner}/${ctx.repo}/commits/${d.sha}`,
              )
            ).files ?? []);
      d.files = list.map((f) => ({
        path: f.filename,
        status: f.status,
        additions: f.additions,
        deletions: f.deletions,
        patch: f.patch,
      }));
      total += list.length;
      if (
        list.some(
          (f) =>
            f.patch === undefined &&
            f.status !== "removed" &&
            f.additions + f.deletions > 0,
        )
      ) {
        noPatch.push(d.sourceKey);
      }
    });
    return {
      adapter: "files",
      status: "ok",
      found: drafts.filter((d) => d.files.length > 0).length,
      summary: `${total} file changes across ${drafts.length} changes`,
      gaps: noPatch.length
        ? [
            {
              what: `${noPatch.length} changes have files without a diff`,
              why: "GitHub omits the diff of binary or very large files",
              fix: "Sorting uses the file paths, which are always present",
            },
          ]
        : [],
      details: { changesWithoutSomeDiffs: noPatch },
    };
  },
};
