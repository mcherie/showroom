import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { changes, evidence, releases } from "@/db/schema";
import { canSeeProject, getViewer } from "@/lib/auth";
import { getStorage, safeKey } from "@/storage";

/** Serve a stored image to someone allowed to see the change it belongs to. */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ key: string[] }> },
) {
  const { key: parts } = await params;
  let key: string;
  try {
    key = safeKey(parts.join("/"));
  } catch {
    return new Response("Bad key", { status: 400 });
  }
  const viewer = await getViewer();
  if (!viewer) return new Response("Sign in first", { status: 401 });
  const [row] = await getDb()
    .select({ projectId: releases.projectId, status: releases.status })
    .from(evidence)
    .innerJoin(changes, eq(evidence.changeId, changes.id))
    .innerJoin(releases, eq(changes.releaseId, releases.id))
    .where(eq(evidence.storageKey, key))
    .limit(1);
  if (
    !row ||
    !(await canSeeProject(viewer, row.projectId)) ||
    (viewer.role === "client" && row.status !== "published")
  ) {
    return new Response("Not found", { status: 404 });
  }
  const storage = await getStorage();
  const file = await storage.get(key);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.bytes), {
    headers: {
      "Content-Type": file.contentType,
      "Cache-Control": "private, max-age=3600",
      "X-Showroom-Storage": storage.name,
    },
  });
}
