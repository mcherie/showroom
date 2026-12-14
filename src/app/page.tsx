import { redirect } from "next/navigation";
import { requireViewer, visibleProjects } from "@/lib/auth";
import { publishedReleasesOf } from "@/lib/data";

export default async function Home() {
  const viewer = await requireViewer("/");
  if (viewer.role === "team") redirect("/projects");
  const projects = await visibleProjects(viewer);
  const releases = (
    await Promise.all(
      projects.map(async (p) =>
        (await publishedReleasesOf(p.id)).map((r) => ({ r, p })),
      ),
    )
  ).flat();
  if (releases.length === 1 && releases[0]) redirect(`/r/${releases[0].r.id}`);
  return (
    <main className="mx-auto max-w-2xl px-6 py-12">
      <h1 className="mb-2 font-bold text-3xl">Your walkthroughs</h1>
      {releases.length === 0 ? (
        <p className="text-muted-foreground">
          Nothing has been published for you yet.
        </p>
      ) : (
        <ul className="space-y-3">
          {releases.map(({ r, p }) => (
            <li key={r.id}>
              <a
                href={`/r/${r.id}`}
                className="block rounded-lg border bg-card p-4 hover:border-primary"
              >
                <span className="font-semibold">{p.name}</span> · What shipped,{" "}
                {r.name}
              </a>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
