import Link from "next/link";
import { notFound } from "next/navigation";
import { ReleaseStatus } from "@/components/showroom/release-status";
import { TeamNav } from "@/components/showroom/team-nav";
import { requireTeam, visibleProjects } from "@/lib/auth";
import {
  commentsFor,
  currentReleaseOf,
  projectBySlug,
  releaseChanges,
  signoffsFor,
} from "@/lib/data";
import { walkthroughSteps } from "@/lib/walkthrough";

export const metadata = { title: "Release status" };

export default async function TeamStatusPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const viewer = await requireTeam(`/p/${slug}/status`);
  const project = await projectBySlug(slug);
  if (!project) notFound();
  const [all, release] = await Promise.all([
    visibleProjects(viewer),
    currentReleaseOf(project),
  ]);
  const list = release ? await releaseChanges(release.id) : [];
  const ids = list.map((c) => c.id);
  const [signoffs, comments] = await Promise.all([
    signoffsFor(ids),
    commentsFor(ids),
  ]);
  return (
    <>
      <TeamNav viewer={viewer} projects={all} current={slug} active="status" />
      <main className="mx-auto max-w-5xl space-y-4 px-6 py-8">
        <div>
          <h1 className="font-bold text-2xl">Release status</h1>
          <p className="text-muted-foreground">
            {release
              ? `${release.name} · ${release.status === "published" ? "published to the client" : "draft, not published yet"}`
              : "Not gathered yet"}
            {release?.status === "published" && (
              <>
                {" · "}
                <Link href={`/r/${release.id}`} className="underline">
                  Open walkthrough
                </Link>
              </>
            )}
          </p>
        </div>
        {release && (
          <ReleaseStatus
            release={release}
            steps={walkthroughSteps(list)}
            signoffs={signoffs}
            comments={comments}
          />
        )}
      </main>
    </>
  );
}
