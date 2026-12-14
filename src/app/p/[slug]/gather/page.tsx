import Link from "next/link";
import { notFound } from "next/navigation";
import { ADAPTERS } from "@/collector";
import { GatherControls } from "@/components/showroom/gather-controls";
import { TeamNav } from "@/components/showroom/team-nav";
import { requireTeam, visibleProjects } from "@/lib/auth";
import {
  currentReleaseOf,
  evidenceFor,
  projectBySlug,
  releaseChanges,
  releaseSources,
} from "@/lib/data";
import { gatherStats } from "@/lib/stats";

export const metadata = { title: "Gather" };

export default async function GatherPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const viewer = await requireTeam(`/p/${slug}/gather`);
  const project = await projectBySlug(slug);
  if (!project) notFound();
  const [all, release] = await Promise.all([
    visibleProjects(viewer),
    currentReleaseOf(project),
  ]);
  const sameRule =
    release &&
    JSON.stringify(release.rule) === JSON.stringify(project.releaseRule);
  const list = release ? await releaseChanges(release.id) : [];
  const ev = await evidenceFor(list.map((c) => c.id));
  const stats = gatherStats(list, ev);
  const sourceRows = release ? await releaseSources(release.id) : [];
  const label = new Map(ADAPTERS.map((a) => [a.name, a.label]));

  return (
    <>
      <TeamNav viewer={viewer} projects={all} current={slug} active="gather" />
      <main className="mx-auto max-w-7xl space-y-6 px-6 py-8">
        <div>
          <h1 className="font-bold text-2xl">Gather</h1>
          <p className="text-muted-foreground">
            {project.repo} ·{" "}
            {release
              ? `${release.name}, last gathered ${release.gatheredAt?.toLocaleString("en-CA") ?? "never"}`
              : "not gathered yet"}
            {release &&
              !sameRule &&
              " (the rule changed since; run the gathering again)"}
          </p>
        </div>
        <GatherControls slug={slug} rule={project.releaseRule} />
        {release && (
          <>
            <section
              className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
              aria-label="What was found"
            >
              {[
                [
                  "Changes found",
                  stats.total,
                  `${stats.prs} pull requests, ${stats.commits} commits`,
                ],
                [
                  "Screen changes",
                  stats.screen,
                  `${stats.screenWithShots} with screenshots`,
                ],
                [
                  "Backend and database",
                  stats.backend + stats.database,
                  `${stats.backend} backend, ${stats.database} database`,
                ],
                [
                  "Behind the scenes",
                  stats.behind,
                  "infrastructure, dependencies, tests",
                ],
              ].map(([title, n, sub]) => (
                <div key={title} className="rounded-lg border bg-card p-5">
                  <p className="text-muted-foreground text-sm">{title}</p>
                  <p className="font-bold text-3xl tabular-nums">{n}</p>
                  <p className="text-muted-foreground text-xs">{sub}</p>
                </div>
              ))}
            </section>
            {stats.screen - stats.screenWithShots > 0 && (
              <p className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900 text-sm">
                {stats.screen - stats.screenWithShots} screen changes have no
                screenshot. Each one says why on the{" "}
                <Link href={`/p/${slug}/correct`} className="underline">
                  Correct
                </Link>{" "}
                screen; the walkthrough shows a Try it link instead.
              </p>
            )}
            <section className="rounded-lg border bg-card">
              <h2 className="border-b p-4 font-semibold">
                What each source found
              </h2>
              <table className="w-full text-sm">
                <thead className="text-left text-muted-foreground">
                  <tr>
                    <th className="p-3 font-medium">Source</th>
                    <th className="p-3 font-medium">Status</th>
                    <th className="p-3 text-right font-medium">Found</th>
                    <th className="p-3 font-medium">Summary and gaps</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {sourceRows.map((s) => (
                    <tr key={s.id} className="align-top">
                      <td className="p-3 font-medium">
                        {label.get(s.adapter) ?? s.adapter}
                      </td>
                      <td className="p-3">
                        <span
                          className={
                            s.status === "ok"
                              ? "rounded bg-emerald-100 px-2 py-0.5 text-emerald-800"
                              : s.status === "partial"
                                ? "rounded bg-amber-100 px-2 py-0.5 text-amber-900"
                                : "rounded bg-red-100 px-2 py-0.5 text-red-800"
                          }
                        >
                          {s.status}
                        </span>
                      </td>
                      <td className="p-3 text-right tabular-nums">{s.found}</td>
                      <td className="p-3">
                        <p>{s.summary}</p>
                        {s.gaps.map((g) => (
                          <p
                            key={g.what}
                            className="text-muted-foreground text-xs"
                          >
                            Gap: {g.what}: {g.why}
                            {g.fix ? ` Fix: ${g.fix}` : ""}
                          </p>
                        ))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </>
        )}
      </main>
    </>
  );
}
