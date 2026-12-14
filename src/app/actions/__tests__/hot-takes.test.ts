import { type Mock, vi } from "vitest";
import { createTake, getTakes, voteTake, getVotedTakes } from "../hot-takes";
import { getRedisClient } from "@/lib/redis";
import createPostHogClient from "@/lib/posthog-client";

vi.mock("@/lib/redis");
vi.mock("@/lib/posthog-client");
vi.mock("nanoid", () => ({ nanoid: () => "test-id-123" }));

const mockPostHog = {
  capture: vi.fn(),
  shutdown: vi.fn().mockResolvedValue(undefined),
};

const mockRedis = {
  set: vi.fn().mockResolvedValue("OK"),
  get: vi.fn(),
  zAdd: vi.fn().mockResolvedValue(1),
  zRange: vi.fn().mockResolvedValue([]),
  sIsMember: vi.fn().mockResolvedValue(false),
  sAdd: vi.fn().mockResolvedValue(1),
  sMembers: vi.fn().mockResolvedValue([]),
};

beforeEach(() => {
  vi.clearAllMocks();
  (getRedisClient as Mock).mockResolvedValue(mockRedis);
  (createPostHogClient as Mock).mockReturnValue(mockPostHog);
});

describe("createTake", () => {
  it("returns success with the created take", async () => {
    const result = await createTake("Hot take!", "session-abc");

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toMatchObject({
        id: "test-id-123",
        content: "Hot take!",
        score: 0,
      });
    }
  });

  it("rejects empty content", async () => {
    const result = await createTake("", "session-abc");

    expect(result.success).toBe(false);
  });

  it("rejects content over 280 characters", async () => {
    const result = await createTake("a".repeat(281), "session-abc");

    expect(result.success).toBe(false);
  });

  it("rejects empty session ID", async () => {
    const result = await createTake("Valid take", "");

    expect(result.success).toBe(false);
  });

  it("trims whitespace from content", async () => {
    const result = await createTake("  padded take  ", "session-abc");

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.content).toBe("padded take");
    }
  });
});

describe("getTakes", () => {
  it("returns empty array when no takes exist", async () => {
    mockRedis.zRange.mockResolvedValue([]);

    const result = await getTakes("new");

    expect(result).toEqual({ success: true, data: [] });
  });

  it("returns takes from Redis", async () => {
    const storedTake = JSON.stringify({
      id: "take-1",
      content: "First!",
      createdAt: 1000,
      score: 5,
    });
    mockRedis.zRange.mockResolvedValue(["take-1"]);
    mockRedis.get.mockResolvedValue(storedTake);

    const result = await getTakes("new");

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toHaveLength(1);
      expect(result.data[0]).toMatchObject({ id: "take-1", content: "First!" });
    }
  });

  it("rejects invalid sort option", async () => {
    const result = await getTakes("trending" as "new");

    expect(result.success).toBe(false);
  });
});

describe("voteTake", () => {
  const storedTake = JSON.stringify({
    id: "take-1",
    content: "Test",
    createdAt: 1000,
    score: 0,
  });

  it("increments score on upvote", async () => {
    mockRedis.get.mockResolvedValue(storedTake);

    const result = await voteTake("take-1", "up", "session-abc");

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.score).toBe(1);
    }
  });

  it("decrements score on downvote", async () => {
    mockRedis.get.mockResolvedValue(storedTake);

    const result = await voteTake("take-1", "down", "session-abc");

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.score).toBe(-1);
    }
  });

  it("prevents double voting", async () => {
    mockRedis.get.mockResolvedValue(storedTake);
    mockRedis.sIsMember.mockResolvedValue(true);

    const result = await voteTake("take-1", "up", "session-abc");

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe("You have already voted on this take");
    }
  });

  it("fails when take does not exist", async () => {
    mockRedis.get.mockResolvedValue(null);

    const result = await voteTake("nonexistent", "up", "session-abc");

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBe("Take not found");
    }
  });
});

describe("getVotedTakes", () => {
  it("returns empty object when no votes cast", async () => {
    mockRedis.sMembers.mockResolvedValue([]);

    const result = await getVotedTakes("session-abc");

    expect(result).toEqual({ success: true, data: {} });
  });

  it("returns vote directions for voted takes", async () => {
    mockRedis.sMembers.mockResolvedValue(["take-1", "take-2"]);
    mockRedis.get
      .mockResolvedValueOnce("up")
      .mockResolvedValueOnce("down");

    const result = await getVotedTakes("session-abc");

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({ "take-1": "up", "take-2": "down" });
    }
  });
});
