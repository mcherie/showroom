"use server";

import { nanoid } from "nanoid";
import * as z from "zod";
import createPostHogClient from "@/lib/posthog-client";
import { getRedisClient } from "@/lib/redis";
import { withActionHandler } from "./shared/utils";

// Types
export interface HotTake {
  id: string;
  content: string;
  createdAt: number;
  score: number;
}

export type SortOption = "new" | "hot";
export type VoteDirection = "up" | "down";

// Validation schemas
const contentSchema = z
  .string()
  .min(1, "Take cannot be empty")
  .max(280, "Take must be 280 characters or less");

const sortSchema = z.enum(["new", "hot"]);

const voteDirectionSchema = z.enum(["up", "down"]);

const sessionIdSchema = z.string().min(1, "Session ID is required");

// Redis key helpers
const KEYS = {
  takesList: "takes:list", // Sorted set by createdAt (newest first)
  takesHot: "takes:hot", // Sorted set by score (highest first)
  take: (id: string) => `take:${id}`, // Individual take JSON
  votes: (sessionId: string) => `votes:${sessionId}`, // Set of voted take IDs
  voteDirection: (sessionId: string, takeId: string) =>
    `vote:${sessionId}:${takeId}`, // Direction of vote
};

/**
 * Get all takes sorted by the specified option
 */
export async function getTakes(sort: SortOption = "new") {
  return withActionHandler(async () => {
    const validSort = sortSchema.parse(sort);
    const redis = await getRedisClient();

    // Get take IDs from appropriate sorted set
    const sortKey = validSort === "new" ? KEYS.takesList : KEYS.takesHot;

    // For "new", get highest scores (most recent timestamps)
    // For "hot", get highest scores (highest vote counts)
    const takeIds = await redis.zRange(sortKey, 0, 49, { REV: true });

    if (takeIds.length === 0) {
      return [] as HotTake[];
    }

    // Fetch all takes in parallel
    const takes = await Promise.all(
      takeIds.map(async (id) => {
        const data = await redis.get(KEYS.take(id));
        if (!data) return null;
        return JSON.parse(data) as HotTake;
      }),
    );

    // Filter out any null values (deleted takes)
    return takes.filter((take): take is HotTake => take !== null);
  });
}

/**
 * Create a new hot take
 */
export async function createTake(content: string, sessionId: string) {
  return withActionHandler(async () => {
    const validContent = contentSchema.parse(content.trim());
    sessionIdSchema.parse(sessionId);

    const redis = await getRedisClient();

    const take: HotTake = {
      id: nanoid(),
      content: validContent,
      createdAt: Date.now(),
      score: 0,
    };

    // Store the take
    await redis.set(KEYS.take(take.id), JSON.stringify(take));

    // Add to sorted sets
    await redis.zAdd(KEYS.takesList, { score: take.createdAt, value: take.id });
    await redis.zAdd(KEYS.takesHot, { score: take.score, value: take.id });

    // Track event
    const posthog = createPostHogClient();
    posthog.capture({
      distinctId: sessionId,
      event: "take_created",
      properties: {
        takeId: take.id,
        contentLength: validContent.length,
      },
    });
    await posthog.shutdown();

    return take;
  }, sessionId);
}

/**
 * Vote on a take (up or down)
 * Each session can only vote once per take
 */
export async function voteTake(
  takeId: string,
  direction: VoteDirection,
  sessionId: string,
) {
  return withActionHandler(async () => {
    const validDirection = voteDirectionSchema.parse(direction);
    sessionIdSchema.parse(sessionId);

    const redis = await getRedisClient();

    // Check if take exists
    const takeData = await redis.get(KEYS.take(takeId));
    if (!takeData) {
      throw new Error("Take not found");
    }

    // Check if already voted
    const hasVoted = await redis.sIsMember(KEYS.votes(sessionId), takeId);
    if (hasVoted) {
      throw new Error("You have already voted on this take");
    }

    const take = JSON.parse(takeData) as HotTake;

    // Update score
    const scoreDelta = validDirection === "up" ? 1 : -1;
    take.score += scoreDelta;

    // Save updated take
    await redis.set(KEYS.take(takeId), JSON.stringify(take));

    // Update hot sorted set with new score
    await redis.zAdd(KEYS.takesHot, { score: take.score, value: takeId });

    // Record vote to prevent double-voting
    await redis.sAdd(KEYS.votes(sessionId), takeId);
    await redis.set(KEYS.voteDirection(sessionId, takeId), validDirection);

    // Track event
    const posthog = createPostHogClient();
    posthog.capture({
      distinctId: sessionId,
      event: "take_voted",
      properties: {
        takeId,
        direction: validDirection,
        newScore: take.score,
      },
    });
    await posthog.shutdown();

    return take;
  }, sessionId);
}

/**
 * Check which takes the session has voted on
 */
export async function getVotedTakes(sessionId: string) {
  return withActionHandler(async () => {
    sessionIdSchema.parse(sessionId);
    const redis = await getRedisClient();

    const votedIds = await redis.sMembers(KEYS.votes(sessionId));

    // Get the direction of each vote
    const votes: Record<string, VoteDirection> = {};
    await Promise.all(
      votedIds.map(async (takeId) => {
        const direction = await redis.get(
          KEYS.voteDirection(sessionId, takeId),
        );
        if (direction === "up" || direction === "down") {
          votes[takeId] = direction;
        }
      }),
    );

    return votes;
  }, sessionId);
}
