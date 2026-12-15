import { and, count, eq } from "drizzle-orm";
import Link from "next/link";
import { ClientAccess } from "@/components/showroom/client-access";
import { ProjectForm } from "@/components/showroom/project-form";
import { TeamNav } from "@/components/showroom/team-nav";
import { getDb } from "@/db";
import { changes, members } from "@/db/schema";
import { requireTeam, visibleProjects } from "@/lib/auth";
import { invitesConfigured, LINK_DAYS } from "@/lib/auth/invite";
import { currentReleaseOf } from "@/lib/data";

export const metadata = { title: "Projects" };

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ new?: string; edit?: string }>;
}) {
  const viewer = await requireTeam("/projects");
  const { new: adding, edit } = await searchParams;
  const all = await visibleProjects(viewer);
  const db = getDb();
  const rows = await Promise.all(
    all.map(async (p) => {
      const release = await currentReleaseOf(p);
      const [n] = release
        ? await db
            .select({ n: count() })
            .from(changes)
            .where(eq(changes.releaseId, release.id))
        : [];
      const clients = await db
        .select({ email: members.email })
        .from(members)
        .where(and(eq(members.projectId, p.id), eq(members.role, "client")))
        .orderBy(members.email);
      return { p, release, n: n?.n ?? 0, clients: clients.map((c) => c.email) };
    }),
  );
  const editing = rows.find((r) => r.p.slug === edit);
  const showForm = adding === "1" || all.length === 0;
  return (
    <>
      <TeamNav viewer={viewer} projects={all} active="projects" />
      <main className="mx-auto max-w-5xl px-6 py-8">
        <div className="mb-6 flex items-center justify-between">
          <h1 className="font-bold text-2xl">Projects</h1>
          {!showForm && (
            <Link
              href="/projects?new=1"
              className="rounded-md bg-primary px-4 py-2 font-semibold text-primary-foreground text-sm"
            >
              Add a project
            </Link>
          )}
        </div>
        {(showForm || editing) && (
          <section className="mb-8 rounded-lg border bg-card p-6">
            <h2 className="mb-4 font-semibold text-lg">
              {editing ? `Edit ${editing.p.repo}` : "Add a project"}
            </h2>
            <ProjectForm
              then={editing ? "projects" : "gather"}
              initial={
                editing
                  ? {
                      repo: editing.p.repo,
                      name: editing.p.name,
                      releaseRule: editing.p.releaseRule,
                      tryItUrl: editing.p.tryItUrl ?? undefined,
                      clientEmails: editing.clients.join(", "),
                      hasToken: Boolean(editing.p.githubTokenEncrypted),
                      captureBaseUrl: editing.p.captureRecipe?.baseUrl,
                      capturePages: editing.p.captureRecipe?.pages
                        ?.map((x) => x.path)
                        .join(", "),
                      captureRecipeJson:
                        editing.p.captureRecipe?.previews ||
                        editing.p.captureRecipe?.signIn
                          ? JSON.stringify(editing.p.captureRecipe, null, 2)
                          : undefined,
                    }
                  : undefined
              }
            />
          </section>
        )}
        {rows.length > 0 && (
          <ul className="divide-y rounded-lg border bg-card">
            {rows.map(({ p, release, n, clients }) => (
              <li key={p.id} className="flex flex-wrap items-center gap-4 p-4">
                <div className="min-w-0 flex-1">
                  <Link
                    href={`/p/${p.slug}/gather`}
                    className="font-semibold hover:text-primary"
                  >
                    {p.repo}
                  </Link>
                  <p className="text-muted-foreground text-sm">
                    {release
                      ? `${release.name} · ${n} changes · ${release.status === "published" ? "published" : "draft"}`
                      : "Not gathered yet"}
                  </p>
                </div>
                <Link
                  href={`/p/${p.slug}/gather`}
                  className="text-sm underline"
                >
                  Gather
                </Link>
                <Link
                  href={`/p/${p.slug}/correct`}
                  className="text-sm underline"
                >
                  Correct
                </Link>
                <Link
                  href={`/projects?edit=${p.slug}`}
                  className="text-muted-foreground text-sm underline"
                >
                  Edit
                </Link>
                <ClientAccess
                  slug={p.slug}
                  projectName={p.name}
                  clients={clients}
                  published={release?.status === "published"}
                  canInvite={invitesConfigured()}
                  linkDays={LINK_DAYS}
                />
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
