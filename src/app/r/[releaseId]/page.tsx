import { eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { signOut } from "@/app/actions/auth";
import { EvidenceText, fileUrl } from "@/components/showroom/evidence-view";
import { type Shot, StepReview } from "@/components/showroom/step-review";
import { getDb } from "@/db";
import { projects } from "@/db/schema";
import { canSeeProject, requireViewer } from "@/lib/auth";
import {
  commentsFor,
  evidenceFor,
  releaseById,
  releaseChanges,
  signoffsFor,
} from "@/lib/data";
import { KIND_LABEL, stepStatus, walkthroughSteps } from "@/lib/walkthrough";

export const metadata = { title: "Walkthrough" };

export default async function WalkthroughPage({
  params,
  searchParams,
}: {
  params: Promise<{ releaseId: string }>;
  searchParams: Promise<{ step?: string }>;
}) {
  const { releaseId } = await params;
  const { step: stepParam } = await searchParams;
  const viewer = await requireViewer(`/r/${releaseId}`);
  const release = await releaseById(Number(releaseId));
  if (!release || !(await canSeeProject(viewer, release.projectId))) notFound();
  if (viewer.role === "client" && release.status !== "published") notFound();
  const [project] = await getDb()
    .select()
    .from(projects)
    .where(eq(projects.id, release.projectId));
  if (!project) notFound();

  const all = await releaseChanges(release.id);
  const steps = walkthroughSteps(all);
  const ids = all.map((c) => c.id);
  const [allSignoffs, allComments] = await Promise.all([
    signoffsFor(ids),
    commentsFor(ids),
  ]);
  // Status counts every reviewer's latest decision; the buttons show this viewer's own.
  const latest = new Map(allSignoffs.map((s) => [s.changeId, s.decision]));
  const mine = new Map(
    allSignoffs
      .filter((s) => s.author === viewer.email)
      .map((s) => [s.changeId, s.decision]),
  );
  const reviewed = steps.filter(
    (s) => stepStatus(s, latest) !== "waiting",
  ).length;

  const n = Math.min(
    Math.max(Number(stepParam) || 1, 1),
    Math.max(steps.length, 1),
  );
  const step = steps[n - 1];
  const stepChanges = !step
    ? []
    : step.type === "change"
      ? [step.change, ...step.alsoIn]
      : step.changes;
  const stepIds = stepChanges.map((c) => c.id);
  const ev = await evidenceFor(stepIds);
  const shots: Shot[] = ev
    .filter((e) => e.type === "screenshot" && e.storageKey)
    .map((e) => ({
      id: e.id,
      src: fileUrl(e.storageKey ?? ""),
      label: e.label,
      phase: e.phase === "before" ? "before" : "after",
    }));
  const tryIt = ev.find((e) => e.type === "try-it" && e.url);
  const stepComments = allComments
    .filter((c) => stepIds.includes(c.changeId))
    .map((c) => ({
      ...c,
      authorName: c.authorName ?? c.author,
      createdAt: c.createdAt.toISOString(),
    }));
  const myDecision = step ? stepStatus(step, mine) : "waiting";
  const range = release.name;
  const href = (i: number) => `/r/${release.id}?step=${i}`;

  return (
    <>
      <header className="border-b bg-background">
        <div className="mx-auto flex min-h-16 max-w-7xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-2">
          <p className="font-bold text-lg">
            {project.name}{" "}
            <span className="font-normal text-muted-foreground">
              · What shipped, {range}
            </span>
          </p>
          <div className="ml-auto flex items-center gap-4 text-sm">
            <Link href={`/r/${release.id}/status`} className="underline">
              Release status: {reviewed} of {steps.length} reviewed
            </Link>
            {viewer.role === "team" && (
              <Link
                href={`/p/${project.slug}/correct`}
                className="text-muted-foreground underline"
              >
                Back to Correct
              </Link>
            )}
            <span className="text-muted-foreground">{viewer.name}</span>
            <form action={signOut}>
              <button type="submit" className="text-muted-foreground underline">
                Sign out
              </button>
            </form>
          </div>
        </div>
        <div
          className="h-1.5 bg-muted"
          role="progressbar"
          aria-valuemin={1}
          aria-valuemax={steps.length}
          aria-valuenow={n}
          aria-label="Progress"
        >
          <div
            className="h-full bg-primary transition-all"
            style={{ width: `${steps.length ? (n / steps.length) * 100 : 0}%` }}
          />
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-6 px-6 py-8">
        {!step ? (
          <p>Nothing to walk through in this release.</p>
        ) : (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-3xl space-y-2">
                <p className="text-muted-foreground text-sm">
                  Change {n} of {steps.length} ·{" "}
                  {step.type === "change"
                    ? KIND_LABEL[step.change.kind ?? "maintenance"]
                    : "Behind the scenes"}
                </p>
                <h1 className="font-bold text-3xl">
                  {step.type === "change"
                    ? step.change.title
                    : `${step.changes.length} changes behind the scenes`}
                </h1>
                {step.type === "change" && (
                  <p className="text-lg leading-relaxed">{step.change.note}</p>
                )}
                {step.type === "change" &&
                  step.alsoIn.map((m) => (
                    <p key={m.id} className="text-muted-foreground">
                      Also in this change: {m.note ?? m.title}
                    </p>
                  ))}
              </div>
              {tryIt?.url && (
                <a
                  href={tryIt.url}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground text-sm"
                >
                  Try it
                </a>
              )}
            </div>
            {step.type === "behind" && (
              <ul className="max-w-3xl divide-y rounded-lg border bg-card">
                {step.changes.map((c) => (
                  <li key={c.id} className="p-4">
                    <p className="text-muted-foreground text-xs">
                      {KIND_LABEL[c.kind ?? "maintenance"]}
                    </p>
                    <p>{c.note ?? c.title}</p>
                  </li>
                ))}
              </ul>
            )}
            <StepReview
              key={n}
              changeIds={stepIds}
              commentChangeId={stepIds[0] ?? 0}
              shots={shots}
              comments={stepComments}
              decision={myDecision === "waiting" ? null : myDecision}
              canReview
            />
            {step.type === "change" && (
              <EvidenceText ev={ev.filter((e) => e.type !== "try-it")} />
            )}
            <nav
              className="flex justify-between border-t pt-4"
              aria-label="Steps"
            >
              {n > 1 ? (
                <Link href={href(n - 1)} className="font-semibold underline">
                  ← Previous
                </Link>
              ) : (
                <span />
              )}
              {n < steps.length ? (
                <Link href={href(n + 1)} className="font-semibold underline">
                  Next →
                </Link>
              ) : (
                <Link
                  href={`/r/${release.id}/status`}
                  className="font-semibold underline"
                >
                  See release status →
                </Link>
              )}
            </nav>
          </>
        )}
      </main>
    </>
  );
}
