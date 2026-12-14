import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { getDb } from "@/db";
import { members, type Project, projects } from "@/db/schema";
import { openSession, SESSION_COOKIE, type Viewer } from "./session";

export type { Viewer };

export async function getViewer(): Promise<Viewer | undefined> {
  const jar = await cookies();
  return openSession(jar.get(SESSION_COOKIE)?.value);
}

export async function requireViewer(next?: string): Promise<Viewer> {
  const v = await getViewer();
  if (!v) redirect(`/signin${next ? `?next=${encodeURIComponent(next)}` : ""}`);
  return v;
}

export async function requireTeam(next?: string): Promise<Viewer> {
  const v = await requireViewer(next);
  if (v.role !== "team") notFound();
  return v;
}

/** Projects this viewer may open: every project for the team, only their own for a client. */
export async function visibleProjects(v: Viewer): Promise<Project[]> {
  const db = getDb();
  if (v.role === "team")
    return db.select().from(projects).orderBy(projects.name);
  const rows = await db
    .select({ p: projects })
    .from(members)
    .innerJoin(projects, eq(members.projectId, projects.id))
    .where(
      and(eq(members.email, v.email.toLowerCase()), eq(members.role, "client")),
    );
  return rows.map((r) => r.p);
}

export async function canSeeProject(
  v: Viewer,
  projectId: number,
): Promise<boolean> {
  if (v.role === "team") return true;
  const [row] = await getDb()
    .select()
    .from(members)
    .where(
      and(
        eq(members.projectId, projectId),
        eq(members.email, v.email.toLowerCase()),
        eq(members.role, "client"),
      ),
    );
  return Boolean(row);
}
