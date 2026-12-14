import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { ReleaseStatus } from "@/components/showroom/release-status";
import { getDb } from "@/db";
import { projects } from "@/db/schema";
import { canSeeProject, requireViewer } from "@/lib/auth";
import {
  commentsFor,
  releaseById,
  releaseChanges,
  signoffsFor,
} from "@/lib/data";
import { walkthroughSteps } from "@/lib/walkthrough";

export const metadata = { title: "Release status" };

export default async function ClientStatusPage({
  params,
}: {
  params: Promise<{ releaseId: string }>;
}) {
  const { releaseId } = await params;
  const viewer = await requireViewer(`/r/${releaseId}/status`);
  const release = await releaseById(Number(releaseId));
  if (!release || !(await canSeeProject(viewer, release.projectId))) notFound();
  if (viewer.role === "client" && release.status !== "published") notFound();
  const [project] = await getDb()
    .select()
    .from(projects)
    .where(eq(projects.id, release.projectId));
  if (!project) notFound();
  const all = await releaseChanges(release.id);
  const ids = all.map((c) => c.id);
  const [signoffs, comments] = await Promise.all([
    signoffsFor(ids),
    commentsFor(ids),
  ]);
  return (
    <>
      <header className="border-b bg-background">
        <div className="mx-auto flex min-h-16 max-w-5xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-2">
          <p className="font-bold text-lg">
            {project.name}{" "}
            <span className="font-normal text-muted-foreground">
              · What shipped, {release.name}
            </span>
          </p>
          <div className="ml-auto flex items-center gap-4 text-sm">
            <Link href={`/r/${release.id}`} className="underline">
              Back to the walkthrough
            </Link>
            <span className="text-muted-foreground">{viewer.name}</span>
            <form action={signOut}>
              <button type="submit" className="text-muted-foreground underline">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-4 px-6 py-8">
        <h1 className="font-bold text-2xl">Release status</h1>
        <ReleaseStatus
          release={release}
          steps={walkthroughSteps(all)}
          signoffs={signoffs}
          comments={comments}
        />
      </main>
    </>
  );
}
