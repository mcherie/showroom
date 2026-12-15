import type { GitHub } from "@/collector/github";

/** A build of one commit, found through GitHub's deployments. */
export type Preview = { url: string; sha: string };
export type Lookup = { preview: Preview } | { why: string };

type Deployment = {
  id: number;
  sha: string;
  environment: string;
  created_at: string;
};

/** Preview builds are only ever opened on Vercel's own preview domain, so the bypass secret goes nowhere else. */
export function previewUrl(value: string | null | undefined) {
  if (!value || !URL.canParse(value)) return undefined;
  const u = new URL(value);
  return u.protocol === "https:" && u.hostname.endsWith(".vercel.app")
    ? u.origin
    : undefined;
}

/** Files that can change what a screen shows; tests, stories and docs cannot. */
export function affectsScreen(path: string): boolean {
  return !/(^|\/)(docs|__tests__|e2e)\/|\.(test|spec|stories)\.[jt]sx?$|\.(md|mdx|csv)$/i.test(
    path,
  );
}

export class PreviewFinder {
  private list?: Promise<Deployment[]>;

  constructor(
    private readonly gh: GitHub,
    private readonly repoPath: string,
    private readonly environment: string,
  ) {}

  private async urlOf(d: Deployment): Promise<string | undefined> {
    // GitHub's filter is not enough: an unknown value is ignored, so check what came back.
    if (d.environment !== this.environment) return undefined;
    const statuses = await this.gh.get<
      { state: string; environment_url?: string | null }[]
    >(`/repos/${this.repoPath}/deployments/${d.id}/statuses`);
    return previewUrl(
      statuses.find((s) => s.state === "success" && s.environment_url)
        ?.environment_url,
    );
  }

  /** The preview built from exactly this commit. */
  async forCommit(sha: string | undefined): Promise<Lookup> {
    if (!sha || !/^[0-9a-f]{40}$/.test(sha))
      return { why: "the change's last commit is not known" };
    const found = await this.gh.get<Deployment[]>(
      `/repos/${this.repoPath}/deployments`,
      { sha, environment: this.environment, per_page: 20 },
    );
    for (const d of found.filter((x) => x.sha === sha)) {
      const url = await this.urlOf(d);
      if (url) return { preview: { url, sha } };
    }
    return {
      why: `GitHub lists no finished ${this.environment} deployment for its last commit (${sha.slice(0, 7)})`,
    };
  }

  /**
   * A preview that shows the screen before a change: one where every file the change touched is
   * exactly as it was where the change branched off. The nearest one in time is used.
   */
  async before(
    head: string,
    base: string,
    files: string[],
    unusable: (url: string) => Promise<string | undefined> = async () =>
      undefined,
  ): Promise<Lookup> {
    const paths = files.filter(affectsScreen);
    if (!paths.length)
      return { why: "it changed no file a screen is built from" };
    const compared = await this.gh.get<{ merge_base_commit: { sha: string } }>(
      `/repos/${this.repoPath}/compare/${base}...${head}`,
      { per_page: 1 },
    );
    const from = compared.merge_base_commit.sha;
    this.list ??= this.gh.paginate<Deployment>(
      `/repos/${this.repoPath}/deployments`,
      { environment: this.environment },
      6,
    );
    const all = await this.list;
    const at = Date.parse(
      all.find((d) => d.sha === head)?.created_at ?? all[0]?.created_at ?? "",
    );
    const near = [...new Map(all.map((d) => [d.sha, d])).values()]
      .filter((d) => d.sha !== head && d.environment === this.environment)
      .sort(
        (a, b) =>
          Math.abs(Date.parse(a.created_at) - at) -
          Math.abs(Date.parse(b.created_at) - at),
      )
      .slice(0, 120);
    const want = await this.blobs(from, paths);
    let broken: string | undefined;
    for (const d of near) {
      const got = await this.blobs(d.sha, paths).catch(() => undefined);
      if (!got || got.some((oid, i) => oid !== want[i])) continue;
      const url = await this.urlOf(d);
      if (!url) continue;
      const why = await unusable(url);
      if (!why) return { preview: { url, sha: d.sha } };
      broken = why;
    }
    if (broken)
      return { why: `no build from before it still works: ${broken}` };
    return {
      why: `no ${this.environment} build has its files as they were before the change`,
    };
  }

  /** The git id of each file at a commit; null where the file does not exist. */
  private async blobs(sha: string, paths: string[]) {
    const [owner, name] = this.repoPath.split("/");
    const out: (string | null)[] = [];
    for (let i = 0; i < paths.length; i += 100) {
      const part = paths.slice(i, i + 100);
      const data = await this.gh.graphql<{
        repository: Record<string, { oid: string } | null>;
      }>(
        `query($owner:String!,$name:String!,${part.map((_, n) => `$e${n}:String!`).join(",")}){repository(owner:$owner,name:$name){commit:object(expression:"${sha}"){oid} ${part.map((_, n) => `f${n}:object(expression:$e${n}){oid}`).join(" ")}}}`,
        {
          owner,
          name,
          ...Object.fromEntries(part.map((p, n) => [`e${n}`, `${sha}:${p}`])),
        },
      );
      if (!data.repository.commit) throw new Error(`commit ${sha} is gone`);
      out.push(...part.map((_, n) => data.repository[`f${n}`]?.oid ?? null));
    }
    return out;
  }
}
