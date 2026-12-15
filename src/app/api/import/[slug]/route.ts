import { getDb } from "@/db";
import { teamRequest } from "@/lib/auth/team-request";
import { bundleSchema, importBundle } from "@/lib/carry";
import { getStorage } from "@/storage";

/** Team only: take in notes and own screenshots made on another machine (`pnpm carry`). */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ slug: string }> },
) {
  const refused = await teamRequest(req);
  if (refused) return refused;
  const { slug } = await params;
  const parsed = bundleSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success || parsed.data.slug !== slug)
    return Response.json(
      { error: "Not a bundle for this project" },
      { status: 400 },
    );
  try {
    return Response.json(
      await importBundle(getDb(), await getStorage(), parsed.data),
    );
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "Import failed" },
      { status: 409 },
    );
  }
}
