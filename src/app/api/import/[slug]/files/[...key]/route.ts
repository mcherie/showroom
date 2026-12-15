import { MAX_IMAGE_BYTES, rejectImage } from "@/evidence/image";
import { teamRequest } from "@/lib/auth/team-request";
import { isCaptureKey } from "@/lib/carry";
import { getStorage } from "@/storage";

/** Team only: store one of Showroom's own screenshots before the bundle that names it. */
export async function PUT(
  req: Request,
  { params }: { params: Promise<{ slug: string; key: string[] }> },
) {
  const refused = await teamRequest(req);
  if (refused) return refused;
  const { slug, key: parts } = await params;
  const key = parts.join("/");
  if (!isCaptureKey(slug, key))
    return Response.json(
      { error: "Not a capture of this project" },
      { status: 400 },
    );
  if (Number(req.headers.get("content-length") ?? 0) > MAX_IMAGE_BYTES)
    return Response.json({ error: "Too large" }, { status: 413 });
  const bytes = Buffer.from(await req.arrayBuffer());
  const why = rejectImage(bytes);
  if (why) return Response.json({ error: why }, { status: 400 });
  const storage = await getStorage();
  await storage.put(key, bytes, "image/png");
  return Response.json({ stored: key, in: storage.name });
}
