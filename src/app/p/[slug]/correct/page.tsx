import Link from "next/link";
import { notFound } from "next/navigation";
import { ChangeEditor } from "@/components/showroom/change-editor";
import { EvidenceText, ShotsView } from "@/components/showroom/evidence-view";
import { PublishButton } from "@/components/showroom/publish-button";
import { TeamNav } from "@/components/showroom/team-nav";
import type { Change } from "@/db/schema";
import { requireTeam, visibleProjects } from "@/lib/auth";
import {
  currentReleaseOf,
  evidenceFor,
  projectBySlug,
  releaseChanges,
} from "@/lib/data";
import { cn } from "@/lib/style-utils";
import { KIND_LABEL, STEP_KINDS } from "@/lib/walkthrough";

export const metadata = { title: "Correct" };

export default async function CorrectPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ c?: string }>;
}) {
  const { slug } = await params;
  const { c } = await searchParams;
  const viewer = await requireTeam(`/p/${slug}/correct`);
  const project = await projectBySlug(slug);
  if (!project) notFound();
  const [all, release] = await Promise.all([
    visibleProjects(viewer),
    currentReleaseOf(project),
  ]);
  const list = release ? await releaseChanges(release.id) : [];
  const selected =
    list.find((x) => String(x.id) === c) ??
    list.find((x) => x.kind === "screen") ??
    list[0];
  const ev = selected ? await evidenceFor([selected.id]) : [];
  const groups: [string, Change[]][] = [
    ...STEP_KINDS.map(
      (k) =>
        [KIND_LABEL[k], list.filter((x) => x.kind === k)] as [string, Change[]],
    ),
    [
      "Behind the scenes",
      list.filter((x) => !STEP_KINDS.includes(x.kind ?? "maintenance")),
    ],
  ];

  return (
    <>
      <TeamNav
        viewer={viewer}
        projects={all}
        current={slug}
        active="correct"
        action={
          release && (
            <>
              {release.status === "published" && (
                <Link href={`/r/${release.id}`} className="text-sm underline">
                  Open walkthrough
                </Link>
              )}
              <PublishButton
                releaseId={release.id}
                published={release.status === "published"}
              />
            </>
          )
        }
      />
      {!release ? (
        <main className="mx-auto max-w-3xl px-6 py-12">
          <p>
            Nothing gathered yet.{" "}
            <Link href={`/p/${slug}/gather`} className="underline">
              Run the gathering
            </Link>
            .
          </p>
        </main>
      ) : (
        <main className="mx-auto grid max-w-7xl gap-6 px-6 py-6 lg:grid-cols-[22rem_1fr]">
          <nav
            aria-label="Changes"
            className="space-y-4 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto"
          >
            <p className="text-muted-foreground text-sm">
              {release.name} · {list.length} changes
            </p>
            {groups.map(
              ([title, items]) =>
                items.length > 0 && (
                  <section key={title}>
                    <h2 className="mb-1 font-semibold text-muted-foreground text-xs uppercase tracking-wide">
                      {title} ({items.length})
                    </h2>
                    <ul className="space-y-1">
                      {items.map((x) => (
                        <li key={x.id}>
                          <Link
                            href={`/p/${slug}/correct?c=${x.id}`}
                            aria-current={
                              x.id === selected?.id ? "true" : undefined
                            }
                            className={cn(
                              "block rounded-md border px-3 py-2 text-sm",
                              x.id === selected?.id
                                ? "border-primary bg-primary/5"
                                : "bg-card hover:border-primary/50",
                              (x.hidden || x.mergedIntoId) && "opacity-60",
                            )}
                          >
                            <span className="line-clamp-2">{x.title}</span>
                            <span className="text-muted-foreground text-xs">
                              {x.origin === "pr"
                                ? `#${x.number}`
                                : x.sha?.slice(0, 7)}
                              {x.noteEdited && " · note fixed"}
                              {x.hidden && " · hidden"}
                              {x.mergedIntoId && " · merged"}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </section>
                ),
            )}
          </nav>
          {selected && (
            <article className="space-y-6">
              <header>
                <p className="text-muted-foreground text-sm">
                  {KIND_LABEL[selected.kind ?? "maintenance"]} ·{" "}
                  {selected.kindReason}
                </p>
                <h1 className="font-bold text-2xl">{selected.title}</h1>
                <a
                  href={selected.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-muted-foreground text-sm underline"
                >
                  {selected.origin === "pr"
                    ? `Pull request #${selected.number}`
                    : `Commit ${selected.sha?.slice(0, 7)}`}{" "}
                  by {selected.author}
                </a>
              </header>
              <section className="rounded-lg border bg-card p-5">
                <ChangeEditor
                  key={selected.id}
                  change={{
                    id: selected.id,
                    note: selected.note ?? "",
                    kind: selected.kind ?? "maintenance",
                    hidden: selected.hidden,
                    mergedIntoId: selected.mergedIntoId,
                    noteSource: selected.noteSource,
                  }}
                  others={list
                    .filter((x) => x.id !== selected.id && !x.mergedIntoId)
                    .map((x) => ({ id: x.id, title: x.title }))}
                  kindLabels={KIND_LABEL}
                />
              </section>
              <ShotsView ev={ev} />
              <EvidenceText ev={ev} />
            </article>
          )}
        </main>
      )}
    </>
  );
}
