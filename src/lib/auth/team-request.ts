import { getViewer } from "./index";
import { appOrigin } from "./origin";

/** For API routes that write: undefined when a signed-in team member sent this from the app itself, else the refusal. */
export async function teamRequest(req: Request): Promise<Response | undefined> {
  const viewer = await getViewer();
  if (!viewer)
    return Response.json({ error: "Sign in first" }, { status: 401 });
  if (viewer.role !== "team")
    return Response.json({ error: "Not found" }, { status: 404 });
  // Browsers always send Origin on a write, so another site's page cannot use the session.
  if (req.headers.get("origin") !== new URL(appOrigin(req)).origin)
    return Response.json({ error: "Wrong origin" }, { status: 403 });
  return undefined;
}
