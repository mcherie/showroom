import { type Mock, vi } from "vitest";
import { withActionHandler } from "../utils";
import createPostHogClient from "@/lib/posthog-client";

// Mock PostHog
vi.mock("@/lib/posthog-client");

const mockPostHog = {
  capture: vi.fn(),
  shutdown: vi.fn().mockResolvedValue(undefined),
};

beforeEach(() => {
  vi.clearAllMocks();
  (createPostHogClient as Mock).mockReturnValue(mockPostHog);
});

describe("withActionHandler", () => {
  describe("success cases", () => {
    it("returns success result when action completes successfully", async () => {
      const action = vi.fn().mockResolvedValue({ userId: "123" });

      const result = await withActionHandler(action);

      expect(result).toEqual({
        success: true,
        data: { userId: "123" },
      });
    });

    it("returns success result with void data", async () => {
      const action = vi.fn().mockResolvedValue(undefined);

      const result = await withActionHandler(action);

      expect(result).toEqual({
        success: true,
        data: undefined,
      });
    });

    it("does not report to PostHog on success", async () => {
      const action = vi.fn().mockResolvedValue("ok");

      await withActionHandler(action);

      expect(mockPostHog.capture).not.toHaveBeenCalled();
    });
  });

  describe("error handling", () => {
    it("catches errors and returns error result with message", async () => {
      const action = vi.fn().mockRejectedValue(new Error("Test error"));

      const result = await withActionHandler(action);

      expect(result).toEqual({
        success: false,
        error: "Test error",
      });
    });

    it("returns generic message for non-Error thrown values", async () => {
      const action = vi.fn().mockRejectedValue("String error");

      const result = await withActionHandler(action);

      expect(result).toEqual({
        success: false,
        error: "Unknown error occurred",
      });
    });

    it("reports error to PostHog as anonymous when no distinctId", async () => {
      const action = vi.fn().mockRejectedValue(new Error("fail"));

      await withActionHandler(action);

      expect(mockPostHog.capture).toHaveBeenCalledWith(
        expect.objectContaining({
          distinctId: "anonymous",
          event: "server_action_error",
        }),
      );
      expect(mockPostHog.shutdown).toHaveBeenCalled();
    });

    it("reports error to PostHog with user ID when distinctId provided", async () => {
      const action = vi.fn().mockRejectedValue(new Error("fail"));

      await withActionHandler(action, "user-123");

      expect(mockPostHog.capture).toHaveBeenCalledWith(
        expect.objectContaining({
          distinctId: "user-123",
          event: "server_action_error",
        }),
      );
    });

    it("still returns error result when PostHog fails", async () => {
      mockPostHog.shutdown.mockRejectedValueOnce(new Error("PostHog down"));
      const action = vi.fn().mockRejectedValue(new Error("Action error"));

      const result = await withActionHandler(action);

      expect(result).toEqual({
        success: false,
        error: "Action error",
      });
    });
  });
});
