import { vi } from "vitest";
import { checkSourceMapUploadAccess } from "@/lib/posthog-source-maps";

const fetchMock = vi.fn();

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function respondWith(status: number, statusText = "") {
  fetchMock.mockResolvedValue(new Response(null, { status, statusText }));
}

const credentials = { personalApiKey: "phx_test_key", projectId: "12345" };

describe("checkSourceMapUploadAccess", () => {
  it("grants access when PostHog accepts the key", async () => {
    respondWith(200);

    expect(await checkSourceMapUploadAccess(credentials)).toEqual({ ok: true });
  });

  it("asks the project's symbol sets whether the key is usable", async () => {
    respondWith(200);

    await checkSourceMapUploadAccess({
      ...credentials,
      host: "https://eu.posthog.com/",
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(
        "https://eu.posthog.com/api/projects/12345/error_tracking/symbol_sets/",
      ),
      expect.objectContaining({
        headers: { Authorization: "Bearer phx_test_key" },
      }),
    );
  });

  it("encodes a projectId containing a slash in the requested URL", async () => {
    respondWith(200);

    await checkSourceMapUploadAccess({ ...credentials, projectId: "12/34" });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(
        "/api/projects/12%2F34/error_tracking/symbol_sets/",
      ),
      expect.anything(),
    );
  });

  it("blames the key when PostHog rejects it", async () => {
    respondWith(401);

    expect(await checkSourceMapUploadAccess(credentials)).toEqual({
      ok: false,
      reason: expect.stringContaining("POSTHOG_API_KEY"),
    });
  });

  it("blames the scope when the key lacks error tracking write", async () => {
    respondWith(403);

    expect(await checkSourceMapUploadAccess(credentials)).toEqual({
      ok: false,
      reason: expect.stringContaining("Error tracking: Write"),
    });
  });

  it("blames the project id when the project is not reachable", async () => {
    respondWith(404);

    expect(await checkSourceMapUploadAccess(credentials)).toEqual({
      ok: false,
      reason: expect.stringContaining("12345"),
    });
  });

  it("reports the status for any other rejection", async () => {
    respondWith(503, "Service Unavailable");

    expect(await checkSourceMapUploadAccess(credentials)).toEqual({
      ok: false,
      reason: expect.stringContaining("503"),
    });
  });

  it("denies access when PostHog cannot be reached", async () => {
    fetchMock.mockRejectedValue(new Error("The operation was aborted"));

    expect(await checkSourceMapUploadAccess(credentials)).toEqual({
      ok: false,
      reason: expect.stringContaining("The operation was aborted"),
    });
  });
});
